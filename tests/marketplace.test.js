'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const InventoryItem = require('../models/InventoryItem');
const Purchase = require('../models/Purchase');
const economy = require('../services/economyService');
const inventory = require('../services/inventoryService');
const playerService = require('../services/playerService');
const marketplace = require('../services/marketplaceService');
const catalog = require('../data/itemCatalog');
const marketplaceCatalog = require('../data/marketplaceCatalog');

let replset;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([User.init(), Transaction.init(), InventoryItem.init(), Purchase.init()]);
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
    Purchase.deleteMany({}),
  ]);
});

async function makeUser(userId) {
  return playerService.ensurePlayer(userId, 'Buyer');
}

async function seed(userId, minor, key) {
  await economy.credit(userId, minor, { idempotencyKey: key });
}

test('product registry is valid, expensive, and excludes business/property', () => {
  assert.equal(marketplaceCatalog.PRODUCT_COUNT, 19);
  assert.equal(marketplaceCatalog.assertMarketplaceCatalog(), undefined);

  const ids = new Set();
  for (const product of Object.values(marketplaceCatalog.PRODUCTS)) {
    const before = ids.size;
    ids.add(product.productId);
    assert.equal(ids.size, before + 1, `duplicate product ${product.productId}`);

    const item = catalog.getItem(product.itemId);
    assert(item, `product ${product.productId} references missing item ${product.itemId}`);
    assert.equal(item.purchasable, true);
    assert.ok(!['Business Empire', 'Properties & Real Estate'].includes(item.category));
    assert.ok(!product.itemId.startsWith('business_') && !product.itemId.startsWith('property_'));
    assert.ok(Number.isSafeInteger(product.priceMinor) && product.priceMinor > 0);
    assert.ok(Number.isSafeInteger(product.grantQty) && product.grantQty > 0);
    assert.ok(Number.isSafeInteger(product.maxPurchaseQty) && product.maxPurchaseQty > 0);
  }

  assert.equal(marketplace.getProduct('badged_car_x1').priceMinor, 60_000_000);
  assert.equal(marketplace.getProduct('hyperbike_x1').priceMinor, 6_000_000);
  assert.equal(marketplace.getProduct('title_charm_x1').priceMinor, 2_500_000);
  assert.equal(marketplace.getProduct('refinement_core_x1').priceMinor, 1_500_000);

  for (const id of ['ancient_relic', 'rare_ore', 'lucky_seven_token', 'group_boost', 'system_key']) {
    assert.equal(catalog.getItem(id).purchasable, false);
    assert.equal(marketplaceCatalog.getProduct(id), null);
  }
  for (const product of Object.values(marketplaceCatalog.PRODUCTS)) {
    assert.ok(!['ancient_relic', 'rare_ore', 'lucky_seven_token', 'group_boost', 'system_key'].includes(product.itemId));
  }
  assert.equal(marketplace.getProduct('business_license'), null);
  assert.equal(marketplace.getProduct('property_house'), null);
});

test('listProducts enriches bundles and sorts by price', () => {
  const list = marketplace.listProducts();
  assert.equal(list.length, 19);
  for (let i = 1; i < list.length; i += 1) {
    assert.ok(list[i - 1].priceMinor <= list[i].priceMinor);
  }

  const car = marketplace.getProduct('badged_car_x1');
  assert.equal(car.price, '600k');
  assert.equal(car.itemName, 'Badged Car');
  assert.equal(car.category, 'GTA & Vehicles');
  assert.equal(car.grantQty, 1);
  assert.equal(car.storage, 'vehicle');

  const ore = marketplace.getProduct('iron_ore_x10');
  assert.equal(ore.price, '300');
  assert.equal(ore.grantQty, 10);
  assert.equal(ore.maxPurchaseQty, 50);
  assert.equal(ore.itemValueMinor, 25_000);
});

test('purchase debits wallet once, grants items, writes ledger and receipt', async () => {
  await makeUser('m1');
  await seed('m1', 1_000_000, 'seed-m1');

  const result = await marketplace.purchase({
    buyerId: 'm1',
    productId: 'iron_ore_x10',
    qty: 2,
    idempotencyKey: 'buy-m1',
  });

  assert.equal(result.ok, true);
  assert.equal(result.idempotent, false);
  assert.equal(result.totalMinor, 60_000);
  assert.equal(result.total, '600');
  assert.equal(result.grantQty, 20);
  assert.equal(result.balanceAfter, 940_000);
  assert.equal(await economy.getWallet('m1'), 940_000);

  const view = await inventory.getInventory('m1');
  const ore = view.items.find((entry) => entry.itemId === 'iron_ore');
  assert.equal(ore.qty, 20);

  assert.equal(await Purchase.countDocuments({ _id: 'buy-m1' }), 1);
  const ledger = await Transaction.findOne({ action: 'marketplace.purchase' }).lean();
  assert.equal(ledger.amount, -60_000);
  assert.equal(ledger.balanceAfter, 940_000);
  assert.equal(ledger.idempotencyKey, 'buy-m1:ledger');
  assert.equal(ledger.metadata.productId, 'iron_ore_x10');
});

test('duplicate purchase with the same key charges and grants once', async () => {
  await makeUser('m2');
  await seed('m2', 1_000_000, 'seed-m2');

  const first = await marketplace.purchase({
    buyerId: 'm2',
    productId: 'iron_ore_x10',
    qty: 2,
    idempotencyKey: 'buy-dup-m2',
  });
  const duplicate = await marketplace.purchase({
    buyerId: 'm2',
    productId: 'iron_ore_x10',
    qty: 2,
    idempotencyKey: 'buy-dup-m2',
  });

  assert.equal(first.idempotent, false);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.balanceAfter, 940_000);
  assert.equal(await economy.getWallet('m2'), 940_000);
  assert.equal((await inventory.getInventory('m2')).items.find((entry) => entry.itemId === 'iron_ore').qty, 20);
  assert.equal(await Purchase.countDocuments({ _id: 'buy-dup-m2' }), 1);
  assert.equal(await Transaction.countDocuments({ action: 'marketplace.purchase' }), 1);
});

test('concurrent duplicate purchase pays exactly once', async () => {
  await makeUser('m3');
  await seed('m3', 1_000_000, 'seed-m3');

  const results = await Promise.all([
    marketplace.purchase({ buyerId: 'm3', productId: 'iron_ore_x10', qty: 1, idempotencyKey: 'buy-race-m3' }),
    marketplace.purchase({ buyerId: 'm3', productId: 'iron_ore_x10', qty: 1, idempotencyKey: 'buy-race-m3' }),
  ]);

  assert.equal(results.every((result) => result.ok), true);
  assert.equal(results.filter((result) => result.idempotent === false).length, 1);
  assert.equal(await economy.getWallet('m3'), 970_000);
  assert.equal((await inventory.getInventory('m3')).items.find((entry) => entry.itemId === 'iron_ore').qty, 10);
  assert.equal(await Purchase.countDocuments({ _id: 'buy-race-m3' }), 1);
  assert.equal(await Transaction.countDocuments({ action: 'marketplace.purchase' }), 1);
});

test('insufficient funds leaves no purchase, ledger, or inventory change', async () => {
  await makeUser('m4');
  await seed('m4', 10_000, 'seed-m4');

  await assert.rejects(
    marketplace.purchase({ buyerId: 'm4', productId: 'badged_car_x1', qty: 1, idempotencyKey: 'buy-poor-m4' }),
    (err) => err.code === 'INSUFFICIENT_FUNDS' && /need 600k/.test(err.message),
  );

  assert.equal(await economy.getWallet('m4'), 10_000);
  assert.equal(await Purchase.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'marketplace.purchase' }), 0);
  assert.equal(await InventoryItem.countDocuments({ userId: 'm4', itemId: 'badged_car' }), 0);
});

test('stack-limit failure rolls back money and writes no purchase', async () => {
  await makeUser('m5');
  await seed('m5', 10_000_000, 'seed-m5');
  await inventory.addItem('m5', 'iron_ore', 990);

  await assert.rejects(
    marketplace.purchase({ buyerId: 'm5', productId: 'iron_ore_x10', qty: 2, idempotencyKey: 'buy-stack-m5' }),
    (err) => err.code === 'STACK_LIMIT',
  );

  assert.equal(await economy.getWallet('m5'), 10_000_000);
  assert.equal((await InventoryItem.findOne({ userId: 'm5', itemId: 'iron_ore' }).lean()).qty, 990);
  assert.equal(await Purchase.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'marketplace.purchase' }), 0);
});

test('invalid products, quantities, keys, and buyers write nothing', async () => {
  await makeUser('m6');
  await seed('m6', 1_000_000, 'seed-m6');

  const cases = [
    [{ buyerId: 'm6', productId: 'iron_ore', qty: 1, idempotencyKey: 'k1' }, 'INVALID_PRODUCT'],
    [{ buyerId: 'm6', productId: 'business_license', qty: 1, idempotencyKey: 'k2' }, 'INVALID_PRODUCT'],
    [{ buyerId: 'm6', productId: 'property_house', qty: 1, idempotencyKey: 'k3' }, 'INVALID_PRODUCT'],
    [{ buyerId: 'm6', productId: undefined, qty: 1, idempotencyKey: 'k4' }, 'INVALID_PRODUCT'],
    [{ buyerId: 'm6', productId: 'iron_ore_x10', qty: 0, idempotencyKey: 'k5' }, 'INVALID_QUANTITY'],
    [{ buyerId: 'm6', productId: 'iron_ore_x10', qty: -1, idempotencyKey: 'k6' }, 'INVALID_QUANTITY'],
    [{ buyerId: 'm6', productId: 'iron_ore_x10', qty: 1.5, idempotencyKey: 'k7' }, 'INVALID_QUANTITY'],
    [{ buyerId: 'm6', productId: 'iron_ore_x10', qty: 51, idempotencyKey: 'k8' }, 'EXCEEDS_MAX_QUANTITY'],
    [{ buyerId: 'm6', productId: 'iron_ore_x10', qty: 1, idempotencyKey: '   ' }, 'INVALID_IDEMPOTENCY_KEY'],
    [{ buyerId: 'm6', productId: 'iron_ore_x10', qty: 1, idempotencyKey: '' }, 'INVALID_IDEMPOTENCY_KEY'],
  ];

  for (const [input, code] of cases) {
    await assert.rejects(marketplace.purchase(input), (err) => err.code === code, `expected ${code} for ${JSON.stringify(input)}`);
  }

  await assert.rejects(
    marketplace.purchase({ buyerId: 'ghost', productId: 'iron_ore_x10', qty: 1, idempotencyKey: 'k-ghost' }),
    (err) => err.code === 'USER_NOT_FOUND',
  );

  assert.equal(await economy.getWallet('m6'), 1_000_000);
  assert.equal(await Purchase.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'marketplace.purchase' }), 0);
});

test('purchase history is newest-first and honors the limit', async () => {
  await makeUser('m7');
  await seed('m7', 10_000_000, 'seed-m7');

  await marketplace.purchase({ buyerId: 'm7', productId: 'iron_ore_x10', qty: 1, idempotencyKey: 'h1' });
  await marketplace.purchase({ buyerId: 'm7', productId: 'poker_chip_x500', qty: 1, idempotencyKey: 'h2' });

  const history = await marketplace.getPurchaseHistory('m7', 10);
  assert.equal(history.length, 2);
  assert.equal(history[0].productId, 'poker_chip_x500');
  assert.equal(history[0].totalMinor, 750_000);
  assert.equal(history[1].productId, 'iron_ore_x10');
  assert.equal(history[1].totalMinor, 30_000);
  assert.equal(history[0].balanceAfter, 9_220_000);

  const limited = await marketplace.getPurchaseHistory('m7', 1);
  assert.equal(limited.length, 1);
  assert.equal(limited[0].productId, 'poker_chip_x500');
});

test('concurrent different purchases both settle atomically', async () => {
  await makeUser('m8');
  await seed('m8', 10_000_000, 'seed-m8');

  const results = await Promise.all([
    marketplace.purchase({ buyerId: 'm8', productId: 'iron_ore_x10', qty: 1, idempotencyKey: 'conc-m8-1' }),
    marketplace.purchase({ buyerId: 'm8', productId: 'wood_log_x10', qty: 1, idempotencyKey: 'conc-m8-2' }),
  ]);

  assert.equal(results.every((result) => result.ok), true);
  assert.equal(await economy.getWallet('m8'), 9_955_000);
  assert.equal((await inventory.getInventory('m8')).items.find((entry) => entry.itemId === 'iron_ore').qty, 10);
  assert.equal((await inventory.getInventory('m8')).items.find((entry) => entry.itemId === 'wood_log').qty, 10);
  assert.equal(await Purchase.countDocuments({ buyerId: 'm8' }), 2);
  assert.equal(await Transaction.countDocuments({ action: 'marketplace.purchase' }), 2);
});

test('stack-1 item purchases roll back when the buyer already owns it', async () => {
  await makeUser('m9');
  await seed('m9', 10_000_000, 'seed-m9');
  await inventory.addItem('m9', 'iron_sword', 1);

  await assert.rejects(
    marketplace.purchase({ buyerId: 'm9', productId: 'iron_sword_x1', qty: 1, idempotencyKey: 'buy-sword-m9' }),
    (err) => err.code === 'STACK_LIMIT',
  );

  assert.equal(await economy.getWallet('m9'), 10_000_000);
  assert.equal((await InventoryItem.findOne({ userId: 'm9', itemId: 'iron_sword' }).lean()).qty, 1);
  assert.equal(await Purchase.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'marketplace.purchase' }), 0);
});

test('business/property product IDs are rejected and never appear in listings', async () => {
  await makeUser('m10');
  await seed('m10', 100_000_000, 'seed-m10');

  for (const productId of ['business_license', 'property_house', 'business_1', 'property_1']) {
    await assert.rejects(
      marketplace.purchase({ buyerId: 'm10', productId, qty: 1, idempotencyKey: `bp-${productId}` }),
      (err) => err.code === 'INVALID_PRODUCT',
    );
  }

  const listings = marketplace.listProducts();
  assert.ok(listings.length > 0);
  for (const product of listings) {
    assert.ok(!['Business Empire', 'Properties & Real Estate'].includes(product.category));
    assert.ok(!product.itemId.startsWith('business_') && !product.itemId.startsWith('property_'));
  }

  assert.equal(await economy.getWallet('m10'), 100_000_000);
  assert.equal(await Purchase.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'marketplace.purchase' }), 0);
});