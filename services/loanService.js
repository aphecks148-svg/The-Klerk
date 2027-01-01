'use strict';

const Loan = require('../models/Loan');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const {
  creditWithinSession,
  debitWithinSession,
  runIdempotent,
} = require('./economyService');
const { formatMinor } = require('../core/money');

const MIN_LOAN_MINOR = 100_000; // 1,000 K-Cash
const MAX_LOAN_MINOR = 100_000_000; // 1,000,000 K-Cash
const INTEREST_RATE = 0.10;
const INTEREST_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const INTEREST_RATE_PER_DAY = 0.01;
const MAX_INTEREST_MINOR = 10_000_000_000_000; // 100b K-Cash cap

class LoanError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'LoanError';
    this.code = code;
  }
}

function assertLoanAmount(amountMinor) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new LoanError('INVALID_AMOUNT', 'Loan amount must be a positive integer.');
  }
  if (amountMinor < MIN_LOAN_MINOR) {
    throw new LoanError('AMOUNT_TOO_SMALL', `Minimum loan is ${formatMinor(MIN_LOAN_MINOR)}.`);
  }
  if (amountMinor > MAX_LOAN_MINOR) {
    throw new LoanError('AMOUNT_TOO_LARGE', `Maximum loan is ${formatMinor(MAX_LOAN_MINOR)}.`);
  }
  return amountMinor;
}

async function activeLoan(userId) {
  return Loan.findOne({ userId, active: true }).lean();
}

async function loanSummary(userId) {
  const active = await activeLoan(userId);
  const last = await Loan.findOne({ userId }).sort({ createdAt: -1 }).lean();
  return { active, last };
}

/**
 * Rebuild the full command receipt from the committed ledger row when a
 * retry hits the idempotency key. `runIdempotent` intentionally returns a
 * generic result, but commands need principal/interest/repayment details.
 */
async function replayLoan(userId, idempotencyKey, mode) {
  const tx = await Transaction.findOne({ userId, idempotencyKey: `${idempotencyKey}:wallet` }).lean();
  if (!tx) return { ok: true, idempotent: true, balanceAfter: 0 };
  const metadata = tx.metadata || {};
  const loan = metadata.loanId ? await Loan.findById(metadata.loanId).lean() : null;

  if (mode === 'take') {
    return {
      loanId: metadata.loanId,
      principalMinor: metadata.principalMinor || 0,
      interestMinor: metadata.interestMinor || 0,
      outstandingMinor: loan
        ? loan.outstandingMinor
        : (metadata.principalMinor || 0) + (metadata.interestMinor || 0),
      balanceAfter: tx.balanceAfter,
      idempotent: true,
    };
  }

  return {
    loanId: metadata.loanId,
    repaidMinor: metadata.repaidMinor || 0,
    outstandingMinor: loan ? loan.outstandingMinor : 0,
    fullyRepaid: loan ? !loan.active : true,
    balanceAfter: tx.balanceAfter,
    idempotent: true,
  };
}

async function replayClaim(userId, idempotencyKey) {
  const tx = await Transaction.findOne({ userId, idempotencyKey: `${idempotencyKey}:bank` }).lean();
  if (!tx) return { ok: true, idempotent: true, balanceAfter: 0 };
  const metadata = tx.metadata || {};
  return {
    interestMinor: metadata.interestMinor || 0,
    balanceAfter: tx.balanceAfter,
    elapsedMs: metadata.elapsedMs || 0,
    idempotent: true,
  };
}

/**
 * Borrow from the community bank. Principal is credited immediately; 10% 
 * interest is added to the outstanding balance. One active loan per player.
 */
async function takeLoan(userId, amountMinor, idempotencyKey) {
  assertLoanAmount(amountMinor);
  const result = await runIdempotent(userId, `${idempotencyKey}:wallet`, async (session) => {
    const active = await Loan.findOne({ userId, active: true }).session(session);
    if (active) {
      throw new LoanError('ACTIVE_LOAN', `You already have an active loan with ${formatMinor(active.outstandingMinor)} outstanding.`);
    }
    const user = await User.findOne({ userId }).session(session);
    if (!user) throw new LoanError('USER_NOT_FOUND', `Unknown player: ${userId}`);

    const interestMinor = Math.floor(amountMinor * INTEREST_RATE);
    const [loan] = await Loan.create([{
      userId,
      principalMinor: amountMinor,
      interestMinor,
      outstandingMinor: amountMinor + interestMinor,
      active: true,
    }], { session });

    const credit = await creditWithinSession(userId, amountMinor, session, {
      action: 'loan.take',
      idempotencyKey: `${idempotencyKey}:wallet`,
      metadata: { loanId: String(loan._id), principalMinor: amountMinor, interestMinor },
    });

    return {
      loanId: String(loan._id),
      principalMinor: amountMinor,
      interestMinor,
      outstandingMinor: loan.outstandingMinor,
      balanceAfter: credit.balanceAfter,
      idempotent: false,
    };
  });
  if (result.idempotent) return replayLoan(userId, idempotencyKey, 'take');
  return result;
}

/**
 * Repay part or all of the active loan. The amount is clamped to the
 * outstanding balance; a full repayment closes the loan and frees the slot.
 */
async function repayLoan(userId, amountMinor, idempotencyKey) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new LoanError('INVALID_AMOUNT', 'Repayment amount must be a positive integer.');
  }
  const result = await runIdempotent(userId, `${idempotencyKey}:wallet`, async (session) => {
    const loan = await Loan.findOne({ userId, active: true }).session(session);
    if (!loan) throw new LoanError('NO_LOAN', 'You have no active loan to repay.');

    const amount = Math.min(amountMinor, loan.outstandingMinor);
    const debit = await debitWithinSession(userId, amount, session, {
      action: 'loan.repay',
      idempotencyKey: `${idempotencyKey}:wallet`,
      metadata: { loanId: String(loan._id), repaidMinor: amount },
    });

    loan.outstandingMinor -= amount;
    if (loan.outstandingMinor === 0) {
      loan.active = false;
      loan.repaidAt = new Date();
    }
    await loan.save({ session });

    return {
      loanId: String(loan._id),
      repaidMinor: amount,
      outstandingMinor: loan.outstandingMinor,
      fullyRepaid: loan.outstandingMinor === 0,
      balanceAfter: debit.balanceAfter,
      idempotent: false,
    };
  });
  if (result.idempotent) return replayLoan(userId, idempotencyKey, 'repay');
  return result;
}

/**
 * Claim 1% of the bank balance per full 24h period. The timer is advanced in
 * the same transaction as the credit; a duplicate message cannot re-claim.
 */
async function claimInterest(userId, idempotencyKey) {
  return runIdempotent(userId, `${idempotencyKey}:bank`, async (session) => {
    const user = await User.findOne({ userId }).session(session);
    if (!user) throw new LoanError('USER_NOT_FOUND', `Unknown player: ${userId}`);

    const last = user.timers && user.timers.bankInterest ? new Date(user.timers.bankInterest) : new Date(0);
    const elapsedMs = Date.now() - last.getTime();
    if (elapsedMs < INTEREST_COOLDOWN_MS) {
      const seconds = Math.ceil((INTEREST_COOLDOWN_MS - elapsedMs) / 1000);
      throw new LoanError('INTEREST_COOLDOWN', `Interest is available in ${Math.ceil(seconds / 60)} minute(s).`);
    }
    if (user.bank <= 0) throw new LoanError('NO_BANK', 'Your bank balance is zero.');

    const interestMinor = Math.min(
      Math.floor(user.bank * INTEREST_RATE_PER_DAY),
      MAX_INTEREST_MINOR,
    );

    let balanceAfter = user.bank;
    if (interestMinor > 0) {
      const credit = await creditWithinSession(userId, interestMinor, session, {
        action: 'interest.claim',
        balanceField: 'bank',
        idempotencyKey: `${idempotencyKey}:bank`,
        metadata: { interestMinor, rate: INTEREST_RATE_PER_DAY, elapsedMs },
      });
      balanceAfter = credit.balanceAfter;
    }

    await User.updateOne(
      { _id: user._id },
      { $set: { 'timers.bankInterest': new Date() } },
      { session },
    );

    return {
      interestMinor,
      balanceAfter,
      elapsedMs,
      idempotent: false,
    };
  });
  if (result.idempotent) return replayClaim(userId, idempotencyKey);
  return result;
}

module.exports = {
  LoanError,
  MIN_LOAN_MINOR,
  MAX_LOAN_MINOR,
  INTEREST_RATE,
  INTEREST_COOLDOWN_MS,
  INTEREST_RATE_PER_DAY,
  MAX_INTEREST_MINOR,
  activeLoan,
  loanSummary,
  takeLoan,
  repayLoan,
  claimInterest,
};