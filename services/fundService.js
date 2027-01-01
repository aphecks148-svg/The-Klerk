'use strict';

const Fund = require('../models/Fund');
const { debitWithinSession, runIdempotent } = require('./economyService');
const { formatMinor } = require('../core/money');

class FundError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FundError';
    this.code = code;
  }
}

async function summary() {
  const fund = await Fund.findById('community').lean();
  return {
    totalMinor: fund ? fund.totalMinor : 0,
    donorCount: fund ? fund.donorCount : 0,
    total: fund ? formatMinor(fund.totalMinor) : '0',
  };
}

/**
 * Donate K-Cash to the community fund. The wallet debit and the fund increment
 * commit together; the unique ledger key makes retries idempotent.
 */
async function donate(userId, amountMinor, idempotencyKey) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new FundError('INVALID_AMOUNT', 'Donation amount must be a positive integer.');
  }
  return runIdempotent(userId, `${idempotencyKey}:wallet`, async (session) => {
    const fund = await Fund.findByIdAndUpdate(
      'community',
      { $inc: { totalMinor: amountMinor, donorCount: 1 }, $set: { updatedAt: new Date() } },
      { new: true, session, upsert: true },
    );
    const debit = await debitWithinSession(userId, amountMinor, session, {
      action: 'donation',
      idempotencyKey: `${idempotencyKey}:wallet`,
      metadata: { fund: 'community', amountMinor },
    });
    return {
      fundTotalMinor: fund.totalMinor,
      donorCount: fund.donorCount,
      balanceAfter: debit.balanceAfter,
      idempotent: false,
    };
  });
}

module.exports = { FundError, summary, donate };