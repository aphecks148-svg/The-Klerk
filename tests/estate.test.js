'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const InventoryItem = require('../models/InventoryItem');
const Business = require('../models/Business');
const Property = require('../models/Property');
const IncomeClaim = require('../models/IncomeClaim');

const economy = require('../services/economyService');
const playerService = require('../services/playerService');
const business = require('../services/businessService');
const property = require('../services/propertyService');
const bizCatalog = require('../data/businessCatalog');
const propCatalog = require('../data/propertyCatalog');
const { PRODUCTS, PRODUCT_COUNT } = require('../data/marketplaceCatalog');
const { ITEMS } = require('../data/itemCatalog');

const HOUR = 3600000;
const DAY = 24 * HOUR;

let replset;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([
    User.init(),
    Transaction.init(),
    InventoryItem.init(),
    Business.init(),
    Property.init(),
    IncomeClaim.init(),
  ]);
});

after(async () => {
  await mongoose.disconnect();
  if (replset) await replset.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Transaction.deleteMany({}),
    InventoryItem.deleteMany({}),
    Business.deleteMany({}),
    Property.deleteMany({}),
    IncomeClaim.deleteMany({}),
  ]);
});

async function seed(userId, minor) {
  await playerService.ensurePlayer(userId, userId);
  if (minor > 0) {
    await economy.credit(userId, minor, { idempotencyKey: `seed-${userId}-${randomUUID()}` });
  }
}

async function setLastCollected(Model, userId, assetId, date) {
  await Model.updateOne({ userId, assetId }, { $set: { lastCollectedAt: date } });
}

async function walletSum(userId) {
  const [row] = await Transaction.aggregate([
    { $match: { userId, balanceField: 'wallet' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  return row ? row.total : 0;
}

test('business and property catalogs enforce the level-50 ceiling and safe money', () => {
  assert.equal(Object.keys(bizCatalog.BUSINESSES).length, 5);
  assert.equal(Object.keys(propCatalog.PROPERTIES).length, 4);

  for (const id of bizCatalog.BUSINESS_IDS) {
    const entry = bizCatalog.BUSINESSES[id];
    assert.equal(entry.maxLevel, 50);
    assert.ok(entry.baseCostMinor > 0);
    assert.ok(entry.baseIncomePerHourMinor > 0);
    assert.ok(entry.costGrowth > 1);
    assert.ok(entry.incomeGrowth > 1);
    assert.ok(Number.isSafeInteger(bizCatalog.upgradeCostFor(id, 49)));
    assert.ok(Number.isSafeInteger(bizCatalog.incomePerHourFor(id, 50)));
    assert.ok(bizCatalog.upgradeCostFor(id, 49) > entry.baseCostMinor);
  }

  for (const id of propCatalog.PROPERTY_IDS) {
    const entry = propCatalog.PROPERTIES[id];
    assert.equal(entry.maxLevel, 50);
    assert.ok(entry.baseCostMinor > 0);
    assert.ok(entry.baseIncomePerHourMinor > 0);
    assert.ok(entry.costGrowth > 1);
    assert.ok(entry.incomeGrowth > 1);
    assert.ok(Number.isSafeInteger(propCatalog.upgradeCostFor(id, 49)));
    assert.ok(Number.isSafeInteger(propCatalog.incomePerHourFor(id, 50)));
    assert.ok(propCatalog.upgradeCostFor(id, 49) > entry.baseCostMinor);
  }

  assert.ok(bizCatalog.upgradeCostFor('mine', 1) > bizCatalog.purchaseCost('mine'));
  assert.ok(propCatalog.upgradeCostFor('apartment', 1) > propCatalog.purchaseCost('apartment'));
  assert.equal(bizCatalog.incomePerHourFor('mine', 50) > bizCatalog.incomePerHourFor('mine', 1), true);
});

test('business purchase is atomic, asset-idempotent, and fund-capped', async () => {
  await seed('buyer', 100_000_000);
  await seed('poor', 1_000_000);
  const cost = bizCatalog.purchaseCost('mine');

  const first = await business.buyBusiness('buyer', 'mine', { idempotencyKey: 'buy-mine-1' });
  assert.equal(first.ok, true);
  assert.equal(first.idempotent, false);
  assert.equal(first.ownerType, 'business');
  assert.equal(first.assetId, 'mine');
  assert.equal(first.level, 1);
  assert.equal(first.costMinor, cost);
  assert.equal(first.balanceAfterMinor, 100_000_000 - cost);
  assert.equal(await economy.getWallet('buyer'), 100_000_000 - cost);

  const doc = await Business.findOne({ userId: 'buyer', assetId: 'mine' }).lean();
  assert.ok(doc);
  assert.equal(doc.level, 1);
  assert.equal(doc.investedMinor, cost);
  assert.equal(await Transaction.countDocuments({ userId: 'buyer', 'metadata.assetId': 'mine' }), 1);

  const duplicate = await business.buyBusiness('buyer', 'mine', { idempotencyKey: 'buy-mine-1' });
  assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.balanceAfterMinor, first.balanceAfterMinor);
  assert.equal(await economy.getWallet('buyer'), 100_000_000 - cost);
  assert.equal(await Business.countDocuments({ userId: 'buyer', assetId: 'mine' }), 1);

  const sameAssetNewKey = await business.buyBusiness('buyer', 'mine', { idempotencyKey: 'buy-mine-2' });
  assert.equal(sameAssetNewKey.idempotent, true);
  assert.equal(await economy.getWallet('buyer'), 100_000_000 - cost);

  const poorBuy = await business.buyBusiness('poor', 'mine', { idempotencyKey: 'buy-poor' }).catch((err) => err);
  assert.equal(poorBuy.code, 'INSUFFICIENT_FUNDS');
  assert.equal(await economy.getWallet('poor'), 1_000_000);
  assert.equal(await Business.countDocuments({ userId: 'poor' }), 0);
  assert.equal(await Transaction.countDocuments({ userId: 'poor', action: 'asset.buy' }), 0);

  await assert.rejects(
    business.buyBusiness('buyer', 'does-not-exist', { idempotencyKey: 'buy-bad' }),
    (err) => err.code === 'INVALID_ASSET',
  );
  assert.equal(await Business.countDocuments({ userId: 'buyer', assetId: 'does-not-exist' }), 0);
});

test('business upgrades charge the next cost, are idempotent, and stop at level 50', async () => {
  await seed('buyer', 20_000_000_000);
  await seed('broke', 6_000_000);
  await seed('other', 1_000_000_000);

  await business.buyBusiness('buyer', 'mine', { idempotencyKey: 'up-buy' });
  const firstCost = bizCatalog.upgradeCostFor('mine', 1);
  const up1 = await business.upgradeBusiness('buyer', 'mine', { idempotencyKey: 'up-1' });
  assert.equal(up1.idempotent, false);
  assert.equal(up1.level, 2);
  assert.equal(up1.costMinor, firstCost);
  assert.equal(up1.investedMinor, 5_000_000 + firstCost);
  assert.equal(await economy.getWallet('buyer'), 20_000_000_000 - 5_000_000 - firstCost);

  const duplicate = await business.upgradeBusiness('buyer', 'mine', { idempotencyKey: 'up-1' });
  assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.level, 2);
  assert.equal(await economy.getWallet('buyer'), 20_000_000_000 - 5_000_000 - firstCost);

  const concurrent = await Promise.all([
    business.upgradeBusiness('buyer', 'mine', { idempotencyKey: 'up-race' }),
    business.upgradeBusiness('buyer', 'mine', { idempotencyKey: 'up-race' }),
  ]);
  assert.equal(concurrent.filter((result) => result.idempotent === false).length, 1);
  assert.equal((await Business.findOne({ userId: 'buyer', assetId: 'mine' }).lean()).level, 3);

  // Insufficient funds leave the asset and ledger untouched.
  await business.buyBusiness('broke', 'mine', { idempotencyKey: 'broke-buy' });
  const brokeWallet = await economy.getWallet('broke');
  const brokeBefore = await Business.findOne({ userId: 'broke', assetId: 'mine' }).lean();
  const brokeUpgrade = await business.upgradeBusiness('broke', 'mine', { idempotencyKey: 'broke-up' }).catch((err) => err);
  assert.equal(brokeUpgrade.code, 'INSUFFICIENT_FUNDS');
  assert.equal(await economy.getWallet('broke'), brokeWallet);
  assert.equal((await Business.findOne({ userId: 'broke', assetId: 'mine' }).lean()).level, brokeBefore.level);
  assert.equal(await Transaction.countDocuments({ userId: 'broke', action: 'asset.upgrade' }), 0);

  // Another player cannot upgrade or collect someone else's asset.
  await assert.rejects(
    business.upgradeBusiness('other', 'mine', { idempotencyKey: 'other-up' }),
    (err) => err.code === 'NOT_OWNED',
  );
  await assert.rejects(
    business.collectBusiness('other', 'mine', { now: new Date() }),
    (err) => err.code === 'NOT_OWNED',
  );

  // Level 50 is the hard ceiling.
  await Business.updateOne({ userId: 'buyer', assetId: 'mine' }, { $set: { level: 50 } });
  await assert.rejects(
    business.upgradeBusiness('buyer', 'mine', { idempotencyKey: 'up-max' }),
    (err) => err.code === 'MAX_LEVEL',
  );
  assert.equal((await Business.findOne({ userId: 'buyer', assetId: 'mine' }).lean()).level, 50);
});

test('business collection settles intervals, caps at 12h, and is concurrency-safe', async () => {
  await seed('player', 10_000_000_000);
  await business.buyBusiness('player', 'mine', { idempotencyKey: 'coll-buy' });
  const rate1 = bizCatalog.incomePerHourFor('mine', 1);
  assert.equal(rate1, 60_000);

  const base = new Date('2027-03-01T00:00:00.000Z');
  await setLastCollected(Business, 'player', 'mine', new Date(base.getTime()));

  const first = await business.collectBusiness('player', 'mine', {
    now: new Date(base.getTime() + 2 * HOUR),
  });
  assert.equal(first.ok, true);
  assert.equal(first.idempotent, false);
  assert.equal(first.incomeMinor, rate1 * 2);
  assert.equal(first.hours, 2);
  assert.equal(await economy.getWallet('player'), 10_000_000_000 - 5_000_000 + rate1 * 2);
  assert.equal(await IncomeClaim.countDocuments({ userId: 'player', assetId: 'mine' }), 1);

  const immediate = await business.collectBusiness('player', 'mine', {
    now: new Date(base.getTime() + 2 * HOUR),
  });
  assert.equal(immediate.incomeMinor, 0);
  assert.equal(immediate.alreadyCollected, true);
  assert.equal(await economy.getWallet('player'), 10_000_000_000 - 5_000_000 + rate1 * 2);
  assert.equal(await IncomeClaim.countDocuments({ userId: 'player', assetId: 'mine' }), 1);

  // 48h away: each call covers at most 12h and the remainder is collected later.
  // The timer is deliberately moved backwards here; the claim key includes the
  // settled end so it cannot collide with the earlier 2h claim that started at
  // the same timestamp.
  const capStart = new Date('2027-03-02T00:00:00.000Z');
  await setLastCollected(Business, 'player', 'mine', new Date(capStart.getTime() - 48 * HOUR));
  const capped = await business.collectBusiness('player', 'mine', {
    now: capStart,
  });
  assert.equal(capped.hours, 12);
  assert.equal(capped.incomeMinor, rate1 * 12);
  const afterCapped = await Business.findOne({ userId: 'player', assetId: 'mine' }).lean();
  assert.equal(afterCapped.lastCollectedAt.getTime(), capStart.getTime() - 48 * HOUR + 12 * HOUR);

  let total = capped.incomeMinor;
  let cursor = new Date(afterCapped.lastCollectedAt.getTime());
  const end = capStart;
  let guard = 0;
  while (cursor < end && guard < 10) {
    const next = await business.collectBusiness('player', 'mine', {
      now: new Date(Math.min(cursor.getTime() + 12 * HOUR, end.getTime())),
    });
    total += next.incomeMinor;
    cursor = new Date(next.endEpochMs);
    guard += 1;
  }
  assert.equal(total, rate1 * 48);
  assert.equal(guard, 3);

  // Concurrent duplicates for one interval settle once.
  const concurrentStart = new Date('2027-04-01T00:00:00.000Z');
  await setLastCollected(Business, 'player', 'mine', new Date(concurrentStart.getTime() - 3 * HOUR));
  const before = await economy.getWallet('player');
  const concurrentResults = await Promise.all([
    business.collectBusiness('player', 'mine', { now: concurrentStart }),
    business.collectBusiness('player', 'mine', { now: concurrentStart }),
  ]);
  assert.equal(concurrentResults.every((result) => result.ok), true);
  assert.equal(await economy.getWallet('player'), before + rate1 * 3);
  assert.equal(await IncomeClaim.countDocuments({
    userId: 'player',
    assetId: 'mine',
    startEpochMs: concurrentStart.getTime() - 3 * HOUR,
  }), 1);

  // Unknown asset / unowned player are clean errors.
  await assert.rejects(
    business.collectBusiness('player', 'does-not-exist', { now: base }),
    (err) => err.code === 'INVALID_ASSET',
  );
  await assert.rejects(
    business.collectBusiness('stranger', 'mine', { now: base }),
    (err) => err.code === 'NOT_OWNED',
  );
});

test('property purchase, upgrade, and collection follow the same guarantees', async () => {
  await seed('owner', 100_000_000);
  const cost = propCatalog.purchaseCost('apartment');
  const bought = await property.buyProperty('owner', 'apartment', { idempotencyKey: 'prop-buy' });
  assert.equal(bought.ok, true);
  assert.equal(bought.ownerType, 'property');
  assert.equal(bought.level, 1);
  assert.equal(bought.costMinor, cost);
  assert.equal(await economy.getWallet('owner'), 100_000_000 - cost);

  const duplicate = await property.buyProperty('owner', 'apartment', { idempotencyKey: 'prop-buy' });
  assert.equal(duplicate.idempotent, true);
  assert.equal(await Property.countDocuments({ userId: 'owner', assetId: 'apartment' }), 1);

  const upgradeCost = propCatalog.upgradeCostFor('apartment', 1);
  const upgraded = await property.upgradeProperty('owner', 'apartment', { idempotencyKey: 'prop-up' });
  assert.equal(upgraded.level, 2);
  assert.equal(upgraded.costMinor, upgradeCost);
  assert.equal(upgraded.investedMinor, cost + upgradeCost);

  const start = new Date('2027-05-01T00:00:00.000Z');
  await setLastCollected(Property, 'owner', 'apartment', new Date(start.getTime()));
  const rate = propCatalog.incomePerHourFor('apartment', 2);
  const collected = await property.collectProperty('owner', 'apartment', {
    now: new Date(start.getTime() + 3 * HOUR),
  });
  assert.equal(collected.incomeMinor, rate * 3);
  assert.equal(collected.ownerType, 'property');
  assert.equal(await IncomeClaim.countDocuments({ ownerType: 'property', userId: 'owner', assetId: 'apartment' }), 1);

  const duplicateCollect = await property.collectProperty('owner', 'apartment', {
    now: new Date(start.getTime() + 3 * HOUR),
  });
  assert.equal(duplicateCollect.incomeMinor, 0);
  assert.equal(await economy.getWallet('owner'), 100_000_000 - cost - upgradeCost + rate * 3);

  await Property.updateOne({ userId: 'owner', assetId: 'apartment' }, { $set: { level: 50 } });
  await assert.rejects(
    property.upgradeProperty('owner', 'apartment', { idempotencyKey: 'prop-max' }),
    (err) => err.code === 'MAX_LEVEL',
  );
});

test('estate assets never enter inventory or the Central Marketplace', async () => {
  await seed('buyer', 100_000_000);
  await business.buyBusiness('buyer', 'mine', { idempotencyKey: 'iso-business' });
  await property.buyProperty('buyer', 'land', { idempotencyKey: 'iso-property' });

  assert.equal(await InventoryItem.countDocuments({ userId: 'buyer' }), 0);
  assert.equal(PRODUCT_COUNT, 19);
  assert.equal(PRODUCTS.mine, undefined);
  assert.equal(PRODUCTS.land, undefined);
  assert.equal(ITEMS.mine, undefined);
  assert.equal(ITEMS.land, undefined);

  const owned = await business.ownedBusinessList('buyer');
  assert.equal(owned.length, 1);
  assert.equal(owned[0].assetId, 'mine');
  const ownedProperties = await property.ownedPropertyList('buyer');
  assert.equal(ownedProperties.length, 1);
  assert.equal(ownedProperties[0].assetId, 'land');
});

test('wallet ledger stays balanced with estate purchases, upgrades, and income', async () => {
  await seed('ledger', 50_000_000);
  await business.buyBusiness('ledger', 'factory', { idempotencyKey: 'ledger-buy' });
  await business.upgradeBusiness('ledger', 'factory', { idempotencyKey: 'ledger-up' });
  const start = new Date('2027-06-01T00:00:00.000Z');
  await setLastCollected(Business, 'ledger', 'factory', new Date(start.getTime() - 5 * HOUR));
  await business.collectBusiness('ledger', 'factory', { now: new Date(start.getTime() + 5 * HOUR) });

  assert.equal(await walletSum('ledger'), await economy.getWallet('ledger'));
  assert.equal(await Transaction.countDocuments({ userId: 'ledger', action: 'income.asset' }), 1);
});