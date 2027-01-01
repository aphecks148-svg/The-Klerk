'use strict';

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const RewardClaim = require('../models/RewardClaim');
const MoneyTransfer = require('../models/MoneyTransfer');
const { MINOR_PER_UNIT, formatMinor } = require('../core/money');
const { withTransaction } = require('../core/transactions');

const MAX_MONEY = Number.MAX_SAFE_INTEGER;
const MAX_KEY_LENGTH = 200;

class EconomyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'EconomyError';
    this.code = code;
  }
}

function assertMinorAmount(amount, { allowZero = false } = {}) {
  if (!Number.isSafeInteger(amount)) {
    throw new EconomyError('INVALID_AMOUNT', 'Amount must be an integer number of minor units.');
  }
  if (!allowZero && amount <= 0) {
    throw new EconomyError('INVALID_AMOUNT', 'Amount must be greater than zero.');
  }
  if (amount < 0 || amount > MAX_MONEY) {
    throw new EconomyError('INVALID_AMOUNT', 'Amount is outside the safe money range.');
  }
  return amount;
}

function requireIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new EconomyError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
  return key;
}

function buildEntry({ userId, kind, action, amount, balanceAfter, balanceField = 'wallet', counterparty = null, idempotencyKey, metadata = {} }) {
  return {
    userId,
    kind,
    action,
    amount,
    balanceAfter,
    balanceField,
    counterparty,
    idempotencyKey,
    metadata,
  };
}

/**
 * Run a mutation in a transaction. A unique-index conflict on the idempotency
 * key means another request won; re-read and return its result instead of
 * applying a second credit/debit.
 */
async function runIdempotent(userId, keys, fn) {
  const keyList = Array.isArray(keys) ? keys : [keys];
  const keySet = keyList.map((k) => requireIdempotencyKey(k));

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await withTransaction(async (session) => {
        const existing = await Transaction.findOne({ userId, idempotencyKey: { $in: keySet } }).session(session);
        if (existing) {
          return {
            ok: true,
            idempotent: true,
            balanceAfter: existing.balanceAfter,
            transactionId: String(existing._id),
          };
        }
        return fn(session);
      });
    } catch (err) {
      if (err && err.code === 11000) {
        const existing = await Transaction.findOne({ userId, idempotencyKey: { $in: keySet } });
        if (existing) {
          return {
            ok: true,
            idempotent: true,
            balanceAfter: existing.balanceAfter,
            transactionId: String(existing._id),
          };
        }
        // Another transaction may still be committing. Back off before retry.
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw err;
    }
  }
  throw new EconomyError('DUPLICATE_IN_PROGRESS', 'The idempotency key is still being processed; retry shortly.');
}

async function creditWithinSession(userId, amountMinor, session, options = {}) {
  assertMinorAmount(amountMinor);
  const { action = 'credit', idempotencyKey, metadata = {}, balanceField = 'wallet' } = options;
  requireIdempotencyKey(idempotencyKey);
  if (!['wallet', 'bank'].includes(balanceField)) throw new EconomyError('INVALID_FIELD', 'Unknown balance field.');

  const user = await User.findOneAndUpdate(
    { userId },
    { $inc: { [balanceField]: amountMinor } },
    { new: true, session },
  );
  if (!user) throw new EconomyError('USER_NOT_FOUND', `Unknown player: ${userId}`);

  const [entry] = await Transaction.create([buildEntry({
    userId,
    kind: 'credit',
    action,
    amount: amountMinor,
    balanceAfter: user[balanceField],
    balanceField,
    idempotencyKey,
    metadata,
  })], { session });

  return { ok: true, idempotent: false, balanceAfter: user[balanceField], transactionId: String(entry._id) };
}

async function debitWithinSession(userId, amountMinor, session, options = {}) {
  assertMinorAmount(amountMinor);
  const { action = 'debit', idempotencyKey, metadata = {}, balanceField = 'wallet' } = options;
  requireIdempotencyKey(idempotencyKey);
  if (!['wallet', 'bank'].includes(balanceField)) throw new EconomyError('INVALID_FIELD', 'Unknown balance field.');

  const user = await User.findOneAndUpdate(
    { userId, [balanceField]: { $gte: amountMinor } },
    { $inc: { [balanceField]: -amountMinor } },
    { new: true, session },
  );
  if (!user) {
    const exists = await User.exists({ userId }).session(session);
    if (!exists) throw new EconomyError('USER_NOT_FOUND', `Unknown player: ${userId}`);
    throw new EconomyError('INSUFFICIENT_FUNDS', `Not enough ${balanceField} balance.`);
  }

  const [entry] = await Transaction.create([buildEntry({
    userId,
    kind: 'debit',
    action,
    amount: -amountMinor,
    balanceAfter: user[balanceField],
    balanceField,
    idempotencyKey,
    metadata,
  })], { session });

  return { ok: true, idempotent: false, balanceAfter: user[balanceField], transactionId: String(entry._id) };
}

async function credit(userId, amountMinor, options = {}) {
  return runIdempotent(userId, options.idempotencyKey, async (session) =>
    creditWithinSession(userId, amountMinor, session, options));
}

async function debit(userId, amountMinor, options = {}) {
  return runIdempotent(userId, options.idempotencyKey, async (session) =>
    debitWithinSession(userId, amountMinor, session, options));
}

/**
 * Move money between the wallet and vault of one player. Both sides and both
 * ledger rows commit together; the unique idempotency keys prevent double moves.
 */
async function move(userId, from, to, amountMinor, options = {}) {
  if (from === to) throw new EconomyError('INVALID_FIELD', 'From and to must differ.');
  if (!['wallet', 'bank'].includes(from) || !['wallet', 'bank'].includes(to)) {
    throw new EconomyError('INVALID_FIELD', 'Unknown balance field.');
  }
  assertMinorAmount(amountMinor);
  const { action = 'move', idempotencyKey, metadata = {} } = options;
  requireIdempotencyKey(idempotencyKey);

  const outKey = `${idempotencyKey}:out`;
  const inKey = `${idempotencyKey}:in`;

  return runIdempotent(userId, [outKey, inKey], async (session) => {
    const debited = await User.findOneAndUpdate(
      { userId, [from]: { $gte: amountMinor } },
      { $inc: { [from]: -amountMinor } },
      { new: true, session },
    );
    if (!debited) {
      const exists = await User.exists({ userId });
      if (!exists) throw new EconomyError('USER_NOT_FOUND', `Unknown player: ${userId}`);
      throw new EconomyError('INSUFFICIENT_FUNDS', `Not enough ${from} balance.`);
    }

    const credited = await User.findOneAndUpdate(
      { userId },
      { $inc: { [to]: amountMinor } },
      { new: true, session },
    );
    if (!credited) throw new EconomyError('USER_NOT_FOUND', `Unknown player: ${userId}`);

    const out = await Transaction.create([buildEntry({
      userId,
      kind: 'transfer',
      action,
      amount: -amountMinor,
      balanceAfter: debited[from],
      balanceField: from,
      idempotencyKey: outKey,
      metadata: { ...metadata, to, direction: 'out' },
    })], { session });

    const inc = await Transaction.create([buildEntry({
      userId,
      kind: 'credit',
      action,
      amount: amountMinor,
      balanceAfter: credited[to],
      balanceField: to,
      idempotencyKey: inKey,
      metadata: { ...metadata, from, direction: 'in' },
    })], { session });

    return {
      ok: true,
      idempotent: false,
      fromBalance: debited[from],
      toBalance: credited[to],
      transactionId: String(out._id),
      creditedTransactionId: String(inc._id),
    };
  });
}

/**
 * Move money between two players' wallets. Both debits/credits and both ledger
 * rows commit together; the MoneyTransfer _id is the idempotency key.
 */
async function transferTo(fromUserId, toUserId, amountMinor, options = {}) {
  assertMinorAmount(amountMinor);
  const { action = 'transfer', idempotencyKey } = options;
  requireIdempotencyKey(idempotencyKey);
  if (fromUserId === toUserId) {
    throw new EconomyError('SAME_USER', 'Cannot transfer to the same player.');
  }
  if (typeof fromUserId !== 'string' || typeof toUserId !== 'string' ||
      fromUserId.trim() === '' || toUserId.trim() === '') {
    throw new EconomyError('INVALID_USER', 'Valid player IDs are required.');
  }

  const outKey = `${idempotencyKey}:out`;
  const inKey = `${idempotencyKey}:in`;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await withTransaction(async (session) => {
        const existing = await MoneyTransfer.findById(idempotencyKey).session(session);
        if (existing) {
          return {
            ok: true,
            idempotent: true,
            fromBalanceAfter: existing.fromBalanceAfter,
            toBalanceAfter: existing.toBalanceAfter,
            transferId: String(existing._id),
          };
        }

        const [fromExists, toExists] = await Promise.all([
          User.exists({ userId: fromUserId }).session(session),
          User.exists({ userId: toUserId }).session(session),
        ]);
        if (!fromExists) throw new EconomyError('USER_NOT_FOUND', `Unknown sender: ${fromUserId}`);
        if (!toExists) throw new EconomyError('USER_NOT_FOUND', `Unknown recipient: ${toUserId}`);

        const from = await User.findOneAndUpdate(
          { userId: fromUserId, wallet: { $gte: amountMinor } },
          { $inc: { wallet: -amountMinor } },
          { new: true, session },
        );
        if (!from) throw new EconomyError('INSUFFICIENT_FUNDS', 'Not enough wallet balance.');

        const to = await User.findOneAndUpdate(
          { userId: toUserId },
          { $inc: { wallet: amountMinor } },
          { new: true, session },
        );
        if (!to) throw new EconomyError('USER_NOT_FOUND', `Unknown recipient: ${toUserId}`);

        const [out, inc] = await Transaction.create([
          buildEntry({
            userId: fromUserId,
            kind: 'debit',
            action,
            amount: -amountMinor,
            balanceAfter: from.wallet,
            balanceField: 'wallet',
            counterparty: toUserId,
            idempotencyKey: outKey,
            metadata: { toUserId, direction: 'out' },
          }),
          buildEntry({
            userId: toUserId,
            kind: 'credit',
            action,
            amount: amountMinor,
            balanceAfter: to.wallet,
            balanceField: 'wallet',
            counterparty: fromUserId,
            idempotencyKey: inKey,
            metadata: { fromUserId, direction: 'in' },
          }),
        ], { session, ordered: true });

        const transfer = await MoneyTransfer.create([{
          _id: idempotencyKey,
          fromUserId,
          toUserId,
          amountMinor,
          fromBalanceAfter: from.wallet,
          toBalanceAfter: to.wallet,
          action,
        }], { session });

        return {
          ok: true,
          idempotent: false,
          fromBalanceAfter: from.wallet,
          toBalanceAfter: to.wallet,
          transactionId: String(out._id),
          creditedTransactionId: String(inc._id),
          transferId: String(transfer._id),
        };
      });
    } catch (err) {
      if (err && err.code === 11000) {
        const existing = await MoneyTransfer.findById(idempotencyKey).lean();
        if (existing) {
          return {
            ok: true,
            idempotent: true,
            fromBalanceAfter: existing.fromBalanceAfter,
            toBalanceAfter: existing.toBalanceAfter,
            transferId: String(existing._id),
          };
        }
      }
      throw err;
    }
  }

  throw new EconomyError('DUPLICATE_IN_PROGRESS', 'The transfer is still being processed; retry shortly.');
}

function periodKey(period, now = new Date()) {
  const d = new Date(now);
  if (period === 'daily') return d.toISOString().slice(0, 10);
  if (period === 'weekly') {
    const day = (d.getUTCDay() + 6) % 7; // Monday start
    d.setUTCDate(d.getUTCDate() - day);
    d.setUTCHours(0, 0, 0, 0);
    return d.toISOString().slice(0, 10);
  }
  if (period === 'monthly') return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  throw new EconomyError('INVALID_PERIOD', 'Unknown reward period.');
}

/**
 * Claim a bounded daily/weekly/monthly reward. The RewardClaim _id is the
 * idempotency key, so retries and duplicate requests cannot pay twice.
 */
async function claimReward(userId, period, amountMinor, options = {}) {
  assertMinorAmount(amountMinor);
  const { action = 'claim', idempotencyKey, metadata = {} } = options;
  if (!['daily', 'weekly', 'monthly'].includes(period)) {
    throw new EconomyError('INVALID_PERIOD', 'Unknown reward period.');
  }

  const key = periodKey(period);
  // Stable per-period key by default; callers may supply a longer idempotency key.
  const claimId = idempotencyKey || `${userId}:${period}:${key}`;
  const ledgerKey = `${claimId}:ledger`;

  return runIdempotent(userId, [claimId, ledgerKey], async (session) => {
    try {
      await RewardClaim.create([{ _id: claimId, userId, period, periodKey: key, amountMinor }], { session });
    } catch (err) {
      if (err.code !== 11000) throw err;
      const existing = await RewardClaim.findById(claimId).session(session);
      if (existing) {
        const user = await User.findOne({ userId }, { projection: { wallet: 1, bank: 1 } }).session(session);
        if (!user) throw new EconomyError('USER_NOT_FOUND', `Unknown player: ${userId}`);
        return {
          ok: true,
          idempotent: true,
          claimId,
          balanceAfter: user.wallet,
          alreadyClaimed: true,
        };
      }
      throw new EconomyError('DUPLICATE_IN_PROGRESS', 'The claim is still being processed; retry shortly.');
    }

    const user = await User.findOneAndUpdate(
      { userId },
      { $inc: { wallet: amountMinor }, $set: { [`timers.${period}Claim`]: new Date() } },
      { new: true, session },
    );
    if (!user) throw new EconomyError('USER_NOT_FOUND', `Unknown player: ${userId}`);

    const [entry] = await Transaction.create([buildEntry({
      userId,
      kind: 'claim',
      action,
      amount: amountMinor,
      balanceAfter: user.wallet,
      balanceField: 'wallet',
      idempotencyKey: `${claimId}:ledger`,
      metadata: { ...metadata, period, periodKey: key },
    })], { session });

    return {
      ok: true,
      idempotent: false,
      claimId,
      period,
      periodKey: key,
      balanceAfter: user.wallet,
      transactionId: String(entry._id),
    };
  });
}

const claimDaily = (userId, amountMinor, options) => claimReward(userId, 'daily', amountMinor, options);
const claimWeekly = (userId, amountMinor, options) => claimReward(userId, 'weekly', amountMinor, options);
const claimMonthly = (userId, amountMinor, options) => claimReward(userId, 'monthly', amountMinor, options);

async function getWallet(userId) {
  const user = await User.findOne({ userId }, { wallet: 1 }).lean();
  return user ? user.wallet : 0;
}

async function getBank(userId) {
  const user = await User.findOne({ userId }, { bank: 1 }).lean();
  return user ? user.bank : 0;
}

async function getBalance(userId) {
  const user = await User.findOne({ userId }, { wallet: 1, bank: 1 }).lean();
  return user ? user.wallet + user.bank : 0;
}

async function getLeaderboard(limit = 10) {
  const safeLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 10));
  return User.aggregate([
    { $project: { userId: 1, name: 1, wallet: 1, bank: 1, total: { $add: ['$wallet', '$bank'] } } },
    { $sort: { total: -1, userId: 1 } },
    { $limit: safeLimit },
  ]);
}

async function getEconomyStats() {
  const [totals] = await User.aggregate([
    { $group: { _id: null, wallet: { $sum: '$wallet' }, bank: { $sum: '$bank' }, users: { $sum: 1 } } },
  ]);
  const transactions = await Transaction.countDocuments();
  return {
    users: totals?.users || 0,
    walletMinor: totals?.wallet || 0,
    bankMinor: totals?.bank || 0,
    totalMinor: (totals?.wallet || 0) + (totals?.bank || 0),
    transactions,
  };
}

module.exports = {
  MINOR_PER_UNIT,
  MAX_MONEY,
  EconomyError,
  runIdempotent,
  credit,
  debit,
  creditWithinSession,
  debitWithinSession,
  move,
  transferTo,
  claimReward,
  claimDaily,
  claimWeekly,
  claimMonthly,
  getWallet,
  getBank,
  getBalance,
  getLeaderboard,
  getEconomyStats,
  formatMinor,
  periodKey,
};
