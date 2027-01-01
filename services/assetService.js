'use strict';

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { withTransaction } = require('../core/transactions');
const { collectIncome } = require('./incomeService');
const { incomePerHour, upgradeCost, MAX_LEVEL } = require('../core/assetMath');
const { formatMinor } = require('../core/money');
const playerService = require('./playerService');

class AssetError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AssetError';
    this.code = code;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new AssetError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim() === '' || key.length > 200) {
    throw new AssetError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
}

function getCatalogEntry(catalog, assetId) {
  const entry = catalog[assetId];
  if (!entry) throw new AssetError('INVALID_ASSET', `Unknown asset "${assetId}".`);
  return entry;
}

function enrichOwned(doc, catalog) {
  const entry = getCatalogEntry(catalog, doc.assetId);
  const rate = incomePerHour(entry.baseIncomePerHourMinor, entry.incomeGrowth, doc.level);
  const next = doc.level >= MAX_LEVEL
    ? null
    : upgradeCost(entry.baseCostMinor, entry.costGrowth, doc.level);
  return {
    assetId: doc.assetId,
    name: entry.name,
    description: entry.description,
    level: doc.level,
    maxLevel: MAX_LEVEL,
    investedMinor: doc.investedMinor,
    invested: formatMinor(doc.investedMinor),
    incomePerHourMinor: rate,
    incomePerHour: formatMinor(rate),
    nextUpgradeCostMinor: next,
    nextUpgradeCost: next === null ? null : formatMinor(next),
    lastCollectedAt: doc.lastCollectedAt,
  };
}

function purchaseReceipt(doc, catalog, {
  ownerType, idempotent, costMinor, balanceAfterMinor, transactionId, ownedId,
}) {
  const entry = getCatalogEntry(catalog, doc.assetId);
  return {
    ok: true,
    idempotent,
    ownerType,
    assetId: doc.assetId,
    name: entry.name,
    level: doc.level,
    maxLevel: MAX_LEVEL,
    investedMinor: doc.investedMinor,
    invested: formatMinor(doc.investedMinor),
    costMinor,
    costMinorValue: formatMinor(costMinor),
    balanceAfterMinor,
    balanceAfter: formatMinor(balanceAfterMinor),
    ...(transactionId ? { transactionId } : {}),
    ...(ownedId ? { ownedId: String(ownedId) } : {}),
  };
}

function upgradeReceipt(doc, catalog, {
  ownerType, idempotent, costMinor, balanceAfterMinor, transactionId,
}) {
  const entry = getCatalogEntry(catalog, doc.assetId);
  return {
    ok: true,
    idempotent,
    ownerType,
    assetId: doc.assetId,
    name: entry.name,
    level: doc.level,
    maxLevel: MAX_LEVEL,
    investedMinor: doc.investedMinor,
    invested: formatMinor(doc.investedMinor),
    costMinor,
    costMinorValue: formatMinor(costMinor),
    balanceAfterMinor,
    balanceAfter: formatMinor(balanceAfterMinor),
    ...(transactionId ? { transactionId } : {}),
  };
}

async function purchaseAsset({
  model,
  catalog,
  ownerType,
  userId,
  assetId,
  idempotencyKey,
  action = 'asset.buy',
}) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  const entry = getCatalogEntry(catalog, assetId);
  const cost = entry.baseCostMinor;

  await playerService.ensurePlayer(userId, '');

  try {
    return await withTransaction(async (session) => {
      const existing = await model.findOne({ userId, assetId }).session(session);
      if (existing) {
        const player = await User.findOne({ userId }).session(session).select('wallet');
        return purchaseReceipt(existing, catalog, {
          ownerType,
          idempotent: true,
          costMinor: 0,
          balanceAfterMinor: player ? player.wallet : 0,
        });
      }

      const ledger = await Transaction.findOne({ userId, idempotencyKey: `${idempotencyKey}:ledger` }).session(session);
      if (ledger) {
        const ownedAssetId = ledger.metadata && ledger.metadata.assetId;
        const owned = ownedAssetId
          ? await model.findOne({ userId, assetId: ownedAssetId }).session(session)
          : null;
        if (!owned) {
          throw new AssetError('DUPLICATE_IN_PROGRESS', 'The purchase is still being processed; retry shortly.');
        }
        return purchaseReceipt(owned, catalog, {
          ownerType,
          idempotent: true,
          costMinor: Math.abs(ledger.amount),
          balanceAfterMinor: ledger.balanceAfter,
          transactionId: String(ledger._id),
        });
      }

      const player = await User.findOneAndUpdate(
        { userId, wallet: { $gte: cost } },
        { $inc: { wallet: -cost } },
        { new: true, session },
      );
      if (!player) {
        const exists = await User.exists({ userId }).session(session);
        if (!exists) throw new AssetError('USER_NOT_FOUND', `Unknown player: ${userId}`);
        throw new AssetError('INSUFFICIENT_FUNDS', `Not enough wallet balance (need ${formatMinor(cost)}).`);
      }

      const [ledgerEntry] = await Transaction.create([{
        userId,
        kind: 'debit',
        action,
        amount: -cost,
        balanceAfter: player.wallet,
        balanceField: 'wallet',
        counterparty: null,
        idempotencyKey: `${idempotencyKey}:ledger`,
        metadata: {
          ownerType,
          assetId,
          assetName: entry.name,
          level: 1,
          costMinor: cost,
        },
      }], { session });

      const [owned] = await model.create([{
        userId,
        assetId,
        level: 1,
        investedMinor: cost,
        lastCollectedAt: new Date(),
      }], { session });

      return purchaseReceipt(owned, catalog, {
        ownerType,
        idempotent: false,
        costMinor: cost,
        balanceAfterMinor: player.wallet,
        transactionId: String(ledgerEntry._id),
        ownedId: owned._id,
      });
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const existing = await model.findOne({ userId, assetId }).lean();
      if (existing) {
        const player = await User.findOne({ userId }).select('wallet').lean();
        return purchaseReceipt(existing, catalog, {
          ownerType,
          idempotent: true,
          costMinor: 0,
          balanceAfterMinor: player ? player.wallet : 0,
        });
      }
      const ledger = await Transaction.findOne({ userId, idempotencyKey: `${idempotencyKey}:ledger` }).lean();
      if (ledger && ledger.metadata && ledger.metadata.assetId) {
        const owned = await model.findOne({ userId, assetId: ledger.metadata.assetId }).lean();
        if (owned) {
          return purchaseReceipt(owned, catalog, {
            ownerType,
            idempotent: true,
            costMinor: Math.abs(ledger.amount),
            balanceAfterMinor: ledger.balanceAfter,
            transactionId: String(ledger._id),
          });
        }
      }
    }
    throw err;
  }
}

async function upgradeAsset({
  model,
  catalog,
  ownerType,
  userId,
  assetId,
  idempotencyKey,
  action = 'asset.upgrade',
}) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  const entry = getCatalogEntry(catalog, assetId);

  await playerService.ensurePlayer(userId, '');

  return withTransaction(async (session) => {
    const ledger = await Transaction.findOne({ userId, idempotencyKey: `${idempotencyKey}:ledger` }).session(session);
    if (ledger) {
      const ledgerAssetId = ledger.metadata && ledger.metadata.assetId;
      const owned = ledgerAssetId
        ? await model.findOne({ userId, assetId: ledgerAssetId }).session(session)
        : null;
      if (!owned) {
        throw new AssetError('DUPLICATE_IN_PROGRESS', 'The upgrade is still being processed; retry shortly.');
      }
      return upgradeReceipt(owned, catalog, {
        ownerType,
        idempotent: true,
        costMinor: ledger.metadata && ledger.metadata.costMinor !== undefined
          ? ledger.metadata.costMinor
          : Math.abs(ledger.amount),
        balanceAfterMinor: ledger.balanceAfter,
        transactionId: String(ledger._id),
      });
    }

    const owned = await model.findOne({ userId, assetId }).session(session);
    if (!owned) throw new AssetError('NOT_OWNED', `You do not own ${assetId}.`);
    if (owned.level >= MAX_LEVEL) {
      throw new AssetError('MAX_LEVEL', `${entry.name} is already at level ${MAX_LEVEL}.`);
    }

    const cost = upgradeCost(entry.baseCostMinor, entry.costGrowth, owned.level);
    const player = await User.findOneAndUpdate(
      { userId, wallet: { $gte: cost } },
      { $inc: { wallet: -cost } },
      { new: true, session },
    );
    if (!player) {
      const exists = await User.exists({ userId }).session(session);
      if (!exists) throw new AssetError('USER_NOT_FOUND', `Unknown player: ${userId}`);
      throw new AssetError('INSUFFICIENT_FUNDS', `Not enough wallet balance (need ${formatMinor(cost)}).`);
    }

    const [ledgerEntry] = await Transaction.create([{
      userId,
      kind: 'debit',
      action,
      amount: -cost,
      balanceAfter: player.wallet,
      balanceField: 'wallet',
      counterparty: null,
      idempotencyKey: `${idempotencyKey}:ledger`,
      metadata: {
        ownerType,
        assetId,
        assetName: entry.name,
        fromLevel: owned.level,
        toLevel: owned.level + 1,
        costMinor: cost,
      },
    }], { session });

    const updated = await model.findOneAndUpdate(
      { _id: owned._id },
      { $inc: { level: 1, investedMinor: cost } },
      { new: true, session },
    );

    return upgradeReceipt(updated, catalog, {
      ownerType,
      idempotent: false,
      costMinor: cost,
      balanceAfterMinor: player.wallet,
      transactionId: String(ledgerEntry._id),
    });
  });
}

async function ownedAssets({ model, catalog, userId }) {
  assertUserId(userId);
  const docs = await model.find({ userId }).sort({ assetId: 1 }).lean();
  return docs.map((doc) => enrichOwned(doc, catalog));
}

async function collectAsset({
  model,
  catalog,
  ownerType,
  userId,
  assetId,
  now,
  maxHours,
}) {
  const entry = getCatalogEntry(catalog, assetId);
  return collectIncome({
    ownerType,
    userId,
    assetId,
    assetModel: model,
    baseIncomePerHourMinor: entry.baseIncomePerHourMinor,
    incomeGrowth: entry.incomeGrowth,
    now,
    maxHours,
  });
}

module.exports = {
  AssetError,
  MAX_LEVEL,
  enrichOwned,
  purchaseAsset,
  upgradeAsset,
  ownedAssets,
  collectAsset,
};