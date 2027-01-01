'use strict';

const IncomeClaim = require('../models/IncomeClaim');
const User = require('../models/User');
const { withTransaction } = require('../core/transactions');
const { creditWithinSession } = require('./economyService');
const { incomePerHour, MAX_MONEY } = require('../core/assetMath');
const { formatMinor } = require('../core/money');

const MAX_COLLECTION_HOURS = 12;

class IncomeError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'IncomeError';
    this.code = code;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new IncomeError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertAssetId(assetId) {
  if (typeof assetId !== 'string' || assetId.trim() === '') {
    throw new IncomeError('INVALID_ASSET', 'A valid asset ID is required.');
  }
}

function receiptFromClaim(claim, idempotent) {
  return {
    ok: true,
    idempotent,
    ownerType: claim.ownerType,
    assetId: claim.assetId,
    incomeMinor: claim.incomeMinor,
    income: formatMinor(claim.incomeMinor),
    hours: claim.hours,
    ratePerHourMinor: claim.ratePerHourMinor,
    balanceAfterMinor: claim.balanceAfterMinor,
    startEpochMs: claim.startEpochMs,
    endEpochMs: claim.endEpochMs,
    claimId: claim._id,
  };
}

/**
 * Settle one income interval atomically with the wallet credit, the asset's
 * last-collected timestamp, and an IncomeClaim idempotency record.
 *
 * A single call covers at most `maxHours` (default 12). If the player was away
 * longer, the timer advances by only the covered window, so later calls collect
 * the remainder instead of losing or ballooning income. Concurrent duplicates
 * for the same interval either return the original claim or retry into it.
 */
async function collectIncome({
  ownerType,
  userId,
  assetId,
  assetModel,
  baseIncomePerHourMinor,
  incomeGrowth,
  now = new Date(),
  maxHours = MAX_COLLECTION_HOURS,
}) {
  if (ownerType !== 'business' && ownerType !== 'property') {
    throw new IncomeError('INVALID_OWNER_TYPE', 'Owner type must be business or property.');
  }
  assertUserId(userId);
  assertAssetId(assetId);
  if (!assetModel || typeof assetModel.findOne !== 'function') {
    throw new TypeError('collectIncome requires an asset model.');
  }
  if (!Number.isSafeInteger(baseIncomePerHourMinor) || baseIncomePerHourMinor <= 0) {
    throw new IncomeError('INVALID_ASSET', 'Asset base income must be a positive safe integer.');
  }
  if (typeof incomeGrowth !== 'number' || !Number.isFinite(incomeGrowth) || incomeGrowth <= 1) {
    throw new IncomeError('INVALID_ASSET', 'Asset income growth must be greater than 1.');
  }
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new TypeError('now must be a valid Date.');
  if (!Number.isSafeInteger(maxHours) || maxHours <= 0) throw new IncomeError('INVALID_MAX_HOURS', 'maxHours must be a positive integer.');

  const nowMs = now.getTime();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const snapshot = await assetModel.findOne({ userId, assetId }).lean();
    if (!snapshot) throw new IncomeError('NOT_OWNED', `You do not own ${assetId}.`);

    const startEpochMs = new Date(snapshot.lastCollectedAt).getTime();
    if (nowMs <= startEpochMs) {
      return {
        ok: true,
        idempotent: false,
        alreadyCollected: true,
        ownerType,
        assetId,
        incomeMinor: 0,
        income: formatMinor(0),
        hours: 0,
        ratePerHourMinor: 0,
        balanceAfterMinor: null,
        startEpochMs,
        endEpochMs: nowMs,
        claimId: null,
      };
    }

    // Include the settled end in the idempotency key. The start alone can be
    // reused if an operator or clock correction moves the timer backwards; the
    // interval is identified by its full [start, end) span.
    const settledMs = Math.min(nowMs - startEpochMs, maxHours * 3600000);
    const settledEpochMs = startEpochMs + settledMs;
    const settledAt = new Date(settledEpochMs);
    const claimId = `${ownerType}:${userId}:${assetId}:${startEpochMs}:${settledEpochMs}`;

    try {
      return await withTransaction(async (session) => {
        const existing = await IncomeClaim.findById(claimId).session(session);
        if (existing) return receiptFromClaim(existing, true);

        const fresh = await assetModel.findOne({
          _id: snapshot._id,
          lastCollectedAt: new Date(startEpochMs),
        }).session(session);
        if (!fresh) {
          throw Object.assign(new Error('ASSET_CHANGED'), { code: 'ESTATE_CONFLICT' });
        }

        const hours = settledMs / 3600000;
        const ratePerHourMinor = incomePerHour(baseIncomePerHourMinor, incomeGrowth, fresh.level);
        const incomeMinor = Math.min(MAX_MONEY, Math.floor(ratePerHourMinor * hours));

        let balanceAfterMinor;
        if (incomeMinor > 0) {
          const credited = await creditWithinSession(userId, incomeMinor, session, {
            action: 'income.asset',
            idempotencyKey: `${claimId}:wallet`,
            metadata: {
              ownerType,
              assetId,
              startEpochMs,
              endEpochMs: settledAt.getTime(),
              hours,
              ratePerHourMinor,
              incomeMinor,
            },
          });
          balanceAfterMinor = credited.balanceAfter;
        } else {
          const player = await User.findOne({ userId }, { projection: { wallet: 1 } }).session(session);
          if (!player) throw new IncomeError('USER_NOT_FOUND', `Unknown player: ${userId}`);
          balanceAfterMinor = player.wallet;
        }

        const updated = await assetModel.findOneAndUpdate(
          { _id: snapshot._id, lastCollectedAt: new Date(startEpochMs), level: fresh.level },
          { $set: { lastCollectedAt: settledAt } },
          { new: true, session },
        );
        if (!updated) {
          throw Object.assign(new Error('ASSET_CHANGED'), { code: 'ESTATE_CONFLICT' });
        }

        await IncomeClaim.create([{
          _id: claimId,
          ownerType,
          userId,
          assetId,
          startEpochMs,
          endEpochMs: settledAt.getTime(),
          hours,
          ratePerHourMinor,
          incomeMinor,
          balanceAfterMinor,
        }], { session });

        return {
          ok: true,
          idempotent: false,
          alreadyCollected: false,
          ownerType,
          assetId,
          incomeMinor,
          income: formatMinor(incomeMinor),
          hours,
          ratePerHourMinor,
          balanceAfterMinor,
          balanceAfter: formatMinor(balanceAfterMinor),
          startEpochMs,
          endEpochMs: settledAt.getTime(),
          claimId,
        };
      });
    } catch (err) {
      if (err && err.code === 'ESTATE_CONFLICT') continue;
      if (err && err.code === 11000) {
        const existing = await IncomeClaim.findById(claimId).lean();
        if (existing) return receiptFromClaim(existing, true);
      }
      throw err;
    }
  }

  throw new IncomeError('CONFLICT', 'The income collection conflicted; retry shortly.');
}

module.exports = { IncomeError, MAX_COLLECTION_HOURS, collectIncome };