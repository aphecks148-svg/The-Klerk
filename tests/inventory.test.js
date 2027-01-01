'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const InventoryItem = require('../models/InventoryItem');
const ItemTransfer = require('../models/ItemTransfer');
const inventory = require('../services/inventoryService');
const playerService = require('../services/playerService');
const catalog = require('../data/itemCatalog');

let replset;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([User.init(), InventoryItem.init(), ItemTransfer.init()]);
});

after(async () => {
  await mongoose.disconnect();
  if (replset) await replset.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), InventoryItem.deleteMany({}), ItemTransfer.deleteMany({})]);
});

async function makeUser(userId) {
  return playerService.ensurePlayer(userId, 'Tester');
}

test('catalog is unique, valid, expensive at the top, and keeps business/property out', () => {
  assert.equal(catalog.ITEM_COUNT, 24);
  assert.equal(catalog.assertCatalog(), undefined);

  const ids = new Set();
  for (const item of Object.values(catalog.ITEMS)) {
    const before = ids.size;
    ids.add(item.itemId);
    assert.equal(ids.size, before + 1, `duplicate itemId ${item.itemId}`);
    assert.ok(Number.isSafeInteger(item.valueMinor) && item.valueMinor > 0);
    assert.ok(catalog.CATEGORIES.includes(item.category));
    assert.ok(catalog.RARITIES.includes(item.rarity));
    assert.ok(catalog.STORAGE.includes(item.storage));
    assert.ok(!['Business Empire', 'Properties & Real Estate'].includes(item.category));
    assert.ok(!item.itemId.startsWith('business_') && !item.itemId.startsWith('property_'));

    if (item.storage === 'equipment' || item.storage === 'vehicle') {
      assert.equal(item.maxStack, 1);
      assert.equal(item.durable, true);
    }
    if (item.storage === 'vehicle') assert.ok(item.maxFuel > 0);
    if (item.acquisition === 'purchase') assert.equal(item.purchasable, true);
    if (item.acquisition !== 'purchase') assert.equal(item.purchasable, false);
  }

  // The expensive end of the game: a 5m K-Cash quest relic, a 500k K-Cash
  // vehicle, and a 1m K-Cash administrative key that is neither tradable
  // nor purchasable.
  assert.equal(catalog.ITEMS.ancient_relic.valueMinor, 500_000_000);
  assert.equal(catalog.ITEMS.badged_car.valueMinor, 50_000_000);
  assert.equal(catalog.ITEMS.system_key.valueMinor, 100_000_000);
  assert.equal(catalog.ITEMS.system_key.tradable, false);
  assert.equal(catalog.ITEMS.system_key.purchasable, false);
  assert.equal(catalog.getItem('business_license'), null);
  assert.equal(catalog.getItem('property_house'), null);
});

test('add creates one stack and merges duplicate items', async () => {
  await makeUser('inv1');

  const first = await inventory.addItem('inv1', 'iron_ore', 5);
  assert.equal(first.qty, 5);
  assert.equal(first.line.qty, 5);
  assert.equal(first.line.durable, false);
  assert.equal(first.line.fuel, null);
  assert.equal(first.line.maxDurability, 0);

  const second = await inventory.addItem('inv1', 'iron_ore', 3);
  assert.equal(second.qty, 8);
  assert.equal(second.line.qty, 8);

  const docs = await InventoryItem.find({ userId: 'inv1' }).lean();
  assert.equal(docs.length, 1);
  assert.equal(docs[0].qty, 8);
});

test('add enforces stack limits and rejects invalid items/quantities without writes', async () => {
  await makeUser('inv2');
  await inventory.addItem('inv2', 'iron_ore', 998);

  await assert.rejects(
    inventory.addItem('inv2', 'iron_ore', 2),
    (err) => err.code === 'STACK_LIMIT' && /999/.test(err.message),
  );
  assert.equal((await InventoryItem.findOne({ userId: 'inv2', itemId: 'iron_ore' }).lean()).qty, 998);

  await assert.rejects(inventory.addItem('inv2', 'ghost_item', 1), (err) => err.code === 'INVALID_ITEM');
  await assert.rejects(inventory.addItem('inv2', 'iron_ore', 0), (err) => err.code === 'INVALID_QUANTITY');
  await assert.rejects(inventory.addItem('inv2', 'iron_ore', -1), (err) => err.code === 'INVALID_QUANTITY');
  await assert.rejects(inventory.addItem('inv2', 'iron_ore', 1.5), (err) => err.code === 'INVALID_QUANTITY');

  await assert.rejects(inventory.addItem('inv2', 'badged_car', 2), (err) => err.code === 'STACK_LIMIT');
  assert.equal(await InventoryItem.countDocuments({ userId: 'inv2', itemId: 'badged_car' }), 0);

  const doc = await InventoryItem.findOne({ userId: 'inv2', itemId: 'iron_ore' }).lean();
  assert.equal(doc.qty, 998);
});

test('remove is conditional, removes empty stacks, and leaves no partial writes', async () => {
  await makeUser('inv3');
  await inventory.addItem('inv3', 'iron_ore', 10);

  const partial = await inventory.removeItem('inv3', 'iron_ore', 4);
  assert.deepEqual(partial, { itemId: 'iron_ore', removed: 4, remaining: 6, deleted: false });
  assert.equal((await InventoryItem.findOne({ userId: 'inv3', itemId: 'iron_ore' }).lean()).qty, 6);

  await assert.rejects(
    inventory.removeItem('inv3', 'iron_ore', 100),
    (err) => err.code === 'INSUFFICIENT_ITEMS' && /have 6/.test(err.message),
  );
  assert.equal((await InventoryItem.findOne({ userId: 'inv3', itemId: 'iron_ore' }).lean()).qty, 6);

  const emptied = await inventory.removeItem('inv3', 'iron_ore', 6);
  assert.equal(emptied.deleted, true);
  assert.equal(emptied.remaining, 0);
  assert.equal(await InventoryItem.countDocuments({ userId: 'inv3', itemId: 'iron_ore' }), 0);

  await assert.rejects(inventory.removeItem('inv3', 'iron_ore', 1), (err) => err.code === 'ITEM_NOT_FOUND');
  await assert.rejects(inventory.removeItem('inv3', 'ghost_item', 1), (err) => err.code === 'INVALID_ITEM');
});

test('durable items lose durability, break at zero, and can be repaired', async () => {
  await makeUser('inv4');
  await inventory.addItem('inv4', 'title_charm', 1);

  const used = await inventory.useOnce('inv4', 'title_charm');
  assert.equal(used.ok, true);
  assert.equal(used.remaining, 0);
  assert.equal(used.broken, true);

  await assert.rejects(inventory.useOnce('inv4', 'title_charm'), (err) => err.code === 'BROKEN');

  const repaired = await inventory.repair('inv4', 'title_charm');
  assert.equal(repaired.ok, true);
  assert.equal(repaired.durability, 1);
  assert.equal(repaired.broken, false);

  const perfect = await inventory.repair('inv4', 'title_charm');
  assert.equal(perfect.ok, false);
  assert.equal(perfect.reason, 'already_perfect');

  await inventory.addItem('inv4', 'iron_sword', 1);
  const swordUse = await inventory.useOnce('inv4', 'iron_sword');
  assert.equal(swordUse.remaining, 99);
  const swordRepair = await inventory.repair('inv4', 'iron_sword');
  assert.equal(swordRepair.ok, true);
  assert.equal(swordRepair.durability, 100);

  await inventory.addItem('inv4', 'healing_potion', 1);
  await assert.rejects(inventory.useOnce('inv4', 'healing_potion'), (err) => err.code === 'NOT_DURABLE');
  await assert.rejects(inventory.repair('inv4', 'healing_potion'), (err) => err.code === 'NOT_DURABLE');
});

test('vehicle fuel spending is conditional, and refuel/refuse paths are correct', async () => {
  await makeUser('inv5');
  await inventory.addItem('inv5', 'badged_car', 1);

  const spent = await inventory.spendFuel('inv5', 'badged_car', 30);
  assert.equal(spent.ok, true);
  assert.equal(spent.fuel, 70);
  assert.equal((await InventoryItem.findOne({ userId: 'inv5', itemId: 'badged_car' }).lean()).fuel, 70);

  await assert.rejects(
    inventory.spendFuel('inv5', 'badged_car', 80),
    (err) => err.code === 'INSUFFICIENT_FUEL' && /have 70/.test(err.message),
  );
  assert.equal((await InventoryItem.findOne({ userId: 'inv5', itemId: 'badged_car' }).lean()).fuel, 70);

  const full = await inventory.refuel('inv5', 'badged_car');
  assert.equal(full.ok, true);
  assert.equal(full.fuel, 100);

  const again = await inventory.refuel('inv5', 'badged_car');
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'already_full');

  await inventory.addItem('inv5', 'healing_potion', 1);
  await assert.rejects(inventory.refuel('inv5', 'healing_potion'), (err) => err.code === 'NOT_VEHICLE');
  await assert.rejects(inventory.spendFuel('inv5', 'healing_potion'), (err) => err.code === 'NOT_VEHICLE');
  await assert.rejects(inventory.spendFuel('inv5', 'badged_car', 0), (err) => err.code === 'INVALID_QUANTITY');
  await assert.rejects(inventory.spendFuel('inv5', 'badged_car', 1.5), (err) => err.code === 'INVALID_QUANTITY');
});

test('inventory values resolve from the catalog and routes are correct', async () => {
  await makeUser('val1');
  await inventory.addItem('val1', 'iron_ore', 4);
  await inventory.addItem('val1', 'healing_potion', 2);
  await inventory.addItem('val1', 'badged_car', 1);
  await inventory.addItem('val1', 'iron_sword', 1);

  const view = await inventory.getInventory('val1');
  assert.equal(view.items.length, 4);
  assert.equal(view.totalValueMinor, 10_000 + 50_000 + 50_000_000 + 500_000);
  assert.equal(view.totalValue, '505.6k');
  assert.equal(view.unknownCount, 0);
  assert.equal(await inventory.getInventoryValue('val1'), view.totalValueMinor);

  const byId = Object.fromEntries(view.items.map((entry) => [entry.itemId, entry]));
  assert.equal(byId.iron_ore.route, 'inventory');
  assert.equal(byId.healing_potion.route, 'inventory');
  assert.equal(byId.badged_car.route, 'vehicle');
  assert.equal(byId.badged_car.fuel, 100);
  assert.equal(byId.badged_car.durability, 200);
  assert.equal(byId.iron_sword.route, 'inventory');
  assert.equal(byId.iron_sword.equipped, false);
  assert.equal(byId.iron_sword.durability, 100);

  // An unknown legacy row is displayed with zero value rather than crashing.
  await makeUser('val2');
  await InventoryItem.create({ userId: 'val2', itemId: 'ghost_item', qty: 3 });
  const unknown = await inventory.getInventory('val2');
  assert.equal(unknown.unknownCount, 1);
  assert.equal(unknown.totalValueMinor, 0);
  const ghost = unknown.items.find((entry) => entry.itemId === 'ghost_item');
  assert.equal(ghost.name, 'Unknown item');
  assert.equal(ghost.valueMinor, 0);
  assert.equal(ghost.unknown, true);
});

test('transfers are atomic, idempotent, and respect stack limits', async () => {
  await makeUser('tA');
  await makeUser('tB');
  await inventory.addItem('tA', 'iron_ore', 10);

  const first = await inventory.transferItem('tA', 'tB', 'iron_ore', 4, { idempotencyKey: 'tx-1' });
  assert.equal(first.ok, true);
  assert.equal(first.idempotent, false);
  assert.equal(first.fromRemaining, 6);
  assert.equal(first.toQty, 4);
  assert.equal(await InventoryItem.countDocuments({ userId: 'tA', itemId: 'iron_ore' }), 1);
  assert.equal((await InventoryItem.findOne({ userId: 'tA', itemId: 'iron_ore' }).lean()).qty, 6);
  assert.equal((await InventoryItem.findOne({ userId: 'tB', itemId: 'iron_ore' }).lean()).qty, 4);
  assert.equal(await ItemTransfer.countDocuments({ _id: 'tx-1' }), 1);

  const duplicate = await inventory.transferItem('tA', 'tB', 'iron_ore', 4, { idempotencyKey: 'tx-1' });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.idempotent, true);
  assert.equal((await InventoryItem.findOne({ userId: 'tA', itemId: 'iron_ore' }).lean()).qty, 6);
  assert.equal((await InventoryItem.findOne({ userId: 'tB', itemId: 'iron_ore' }).lean()).qty, 4);
  assert.equal(await ItemTransfer.countDocuments({ _id: 'tx-1' }), 1);

  const concurrent = await Promise.all([
    inventory.transferItem('tA', 'tB', 'iron_ore', 2, { idempotencyKey: 'tx-2' }),
    inventory.transferItem('tA', 'tB', 'iron_ore', 2, { idempotencyKey: 'tx-2' }),
  ]);
  assert.equal(concurrent.every((result) => result.ok), true);
  assert.equal((await InventoryItem.findOne({ userId: 'tA', itemId: 'iron_ore' }).lean()).qty, 4);
  assert.equal((await InventoryItem.findOne({ userId: 'tB', itemId: 'iron_ore' }).lean()).qty, 6);
  assert.equal(await ItemTransfer.countDocuments({ _id: 'tx-2' }), 1);

  await assert.rejects(
    inventory.transferItem('tA', 'tB', 'iron_ore', 100, { idempotencyKey: 'tx-3' }),
    (err) => err.code === 'INSUFFICIENT_ITEMS',
  );
  assert.equal((await InventoryItem.findOne({ userId: 'tA', itemId: 'iron_ore' }).lean()).qty, 4);
  assert.equal((await InventoryItem.findOne({ userId: 'tB', itemId: 'iron_ore' }).lean()).qty, 6);
  assert.equal(await ItemTransfer.countDocuments({ _id: 'tx-3' }), 0);

  await inventory.addItem('tA', 'badged_car', 1);
  await inventory.addItem('tB', 'badged_car', 1);
  await assert.rejects(
    inventory.transferItem('tA', 'tB', 'badged_car', 1, { idempotencyKey: 'tx-car' }),
    (err) => err.code === 'STACK_LIMIT',
  );
  assert.equal((await InventoryItem.findOne({ userId: 'tA', itemId: 'badged_car' }).lean()).qty, 1);
  assert.equal((await InventoryItem.findOne({ userId: 'tB', itemId: 'badged_car' }).lean()).qty, 1);
  assert.equal(await ItemTransfer.countDocuments({ _id: 'tx-car' }), 0);

  await assert.rejects(
    inventory.transferItem('tA', 'tA', 'iron_ore', 1, { idempotencyKey: 'tx-self' }),
    (err) => err.code === 'SAME_USER',
  );
  await assert.rejects(
    inventory.transferItem('tA', 'tB', 'ghost_item', 1, { idempotencyKey: 'tx-item' }),
    (err) => err.code === 'INVALID_ITEM',
  );
  await assert.rejects(
    inventory.transferItem('tA', 'tB', 'iron_ore', 0, { idempotencyKey: 'tx-qty' }),
    (err) => err.code === 'INVALID_QUANTITY',
  );
  await assert.rejects(
    inventory.transferItem('tA', 'tB', 'iron_ore', 1, { idempotencyKey: '   ' }),
    (err) => err.code === 'INVALID_IDEMPOTENCY_KEY',
  );
  await assert.rejects(
    inventory.transferItem('ghost', 'tB', 'iron_ore', 1, { idempotencyKey: 'tx-nosender' }),
    (err) => err.code === 'USER_NOT_FOUND',
  );
  await assert.rejects(
    inventory.transferItem('tA', 'ghost', 'iron_ore', 1, { idempotencyKey: 'tx-norecipient' }),
    (err) => err.code === 'USER_NOT_FOUND',
  );
});

test('concurrent adds and removes do not duplicate stacks or lose quantity', async () => {
  await makeUser('conc1');
  await inventory.addItem('conc1', 'iron_ore', 50);

  await Promise.all([
    inventory.addItem('conc1', 'iron_ore', 10),
    inventory.addItem('conc1', 'iron_ore', 20),
  ]);
  let docs = await InventoryItem.find({ userId: 'conc1', itemId: 'iron_ore' }).lean();
  assert.equal(docs.length, 1);
  assert.equal(docs[0].qty, 80);

  await Promise.all([
    inventory.removeItem('conc1', 'iron_ore', 10),
    inventory.removeItem('conc1', 'iron_ore', 20),
  ]);
  docs = await InventoryItem.find({ userId: 'conc1', itemId: 'iron_ore' }).lean();
  assert.equal(docs.length, 1);
  assert.equal(docs[0].qty, 50);
});

test('concurrent same-item additions create one row with the combined quantity', async () => {
  await makeUser('conc2');

  await Promise.all([
    inventory.addItem('conc2', 'crystal_shard', 7),
    inventory.addItem('conc2', 'crystal_shard', 5),
  ]);

  const docs = await InventoryItem.find({ userId: 'conc2', itemId: 'crystal_shard' }).lean();
  assert.equal(docs.length, 1);
  assert.equal(docs[0].qty, 12);
});

test('a player with no items has an empty valued inventory', async () => {
  await makeUser('empty');
  const view = await inventory.getInventory('empty');
  assert.deepEqual(view.items, []);
  assert.equal(view.totalValueMinor, 0);
  assert.equal(view.totalValue, '0');
  assert.equal(view.unknownCount, 0);
});