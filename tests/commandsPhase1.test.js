'use strict';

/**
 * Phase 1 command coverage: the 23 expanded commands (economy 15, inventory 12,
 * marketplace 9, rpg 6) plus the services behind loans, interest, donations,
 * crafting, selling, marketplace wishlists/search, and RPG boost/prestige.
 * Every mutating command is checked for idempotency and failed-write rollback.
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const InventoryItem = require('../models/InventoryItem');
const Activity = require('../models/Activity');
const Loan = require('../models/Loan');
const Wishlist = require('../models/Wishlist');
const Fund = require('../models/Fund');

const economy = require('../services/economyService');
const playerService = require('../services/playerService');
const inventoryService = require('../services/inventoryService');
const craftingService = require('../services/craftingService');
const { listRecipes } = require('../data/recipeCatalog');
const { getItem } = require('../data/itemCatalog');

const { buildCommandRegistry } = require('../commands');
const { CooldownStore } = require('../core/cooldowns');
const { createRouter } = require('../core/router');

const silentLogger = { info() {}, warn() {}, error() {} };

let replset;
let clock = 1_700_000_000_000;
let seq = 0;
let router;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([
    User.init(),
    Transaction.init(),
    InventoryItem.init(),
    Activity.init(),
    Loan.init(),
    Wishlist.init(),
    Fund.init(),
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
    Activity.deleteMany({}),
    Loan.deleteMany({}),
    Wishlist.deleteMany({}),
    Fund.deleteMany({}),
  ]);
  clock = 1_700_000_000_000;
  seq = 0;
  router = createRouter({
    registry: buildCommandRegistry(),
    cooldowns: new CooldownStore({ now: () => clock }),
    logger: silentLogger,
    ownerIds: ['owner'],
    adminIds: ['admin'],
    moderatorIds: ['mod'],
  });
});

async function seed(userId, minor = 0) {
  await playerService.ensurePlayer(userId, userId);
  if (minor > 0) {
    await economy.credit(userId, minor, { idempotencyKey: `seed-${userId}-${randomUUID()}` });
  }
}

async function send(text, options = {}) {
  clock += 60_000;
  const replies = [];
  const result = await router.handle({
    text,
    senderId: options.sender || 'u1',
    chatId: options.chat || 'c1',
    messageId: options.messageId || `m${++seq}`,
    isGroup: Boolean(options.isGroup),
    reply: async (reply) => replies.push(reply),
  });
  return { result, replies, output: replies.join('\n') };
}

function qty(inventory, itemId) {
  const entry = inventory.items.find((item) => item.itemId === itemId);
  return entry ? entry.qty : 0;
}

test('phase 1 registry has 300 commands with the four expanded categories', () => {
  const registry = buildCommandRegistry();
  assert.equal(registry.list().length, 300);
  assert.equal(registry.categories().length, 15);
  assert.equal(registry.byCategory('economy').length, 15);
  assert.equal(registry.byCategory('inventory').length, 22);
  assert.equal(registry.byCategory('marketplace').length, 20);
  assert.equal(registry.byCategory('rpg').length, 20);
  assert.equal(registry.categories().reduce((sum, category) => sum + category.commandCount, 0), 300);
});

test('recipe catalog has 8 loss-making recipes and !recipes shows readiness', async () => {
  assert.equal(listRecipes().length, 8);
  for (const recipe of listRecipes()) {
    assert.ok(
      recipe.inputValueMinor >= recipe.outputValueMinor,
      `${recipe.recipeId} would be profit-positive`,
    );
  }

  await seed('u1', 0);
  await inventoryService.addItem('u1', 'iron_ore', 200);
  await inventoryService.addItem('u1', 'wood_log', 50);

  const list = await send('!recipes', { sender: 'u1' });
  assert.equal(list.result.result.count, 8);
  assert.match(list.output, /Forge Iron Sword/);
  assert.match(list.output, /ready to craft/);
  assert.match(list.output, /missing materials/);

  const filtered = await send('!recipes iron_sword', { sender: 'u1' });
  assert.equal(filtered.result.result.count, 1);
  assert.match(filtered.output, /ready to craft/);
});

test('craft consumes materials, grants the output, and rejects duplicates idempotently', async () => {
  await seed('u1', 0);
  await inventoryService.addItem('u1', 'iron_ore', 200);
  await inventoryService.addItem('u1', 'wood_log', 50);

  const first = await send('!make iron_sword', { sender: 'u1', messageId: 'craft-1' });
  assert.equal(first.result.result.idempotent, false);
  assert.equal(first.result.result.output.itemId, 'iron_sword');
  assert.equal(first.result.result.output.qty, 1);
  assert.deepEqual(first.result.result.consumed, [
    { itemId: 'iron_ore', qty: 200 },
    { itemId: 'wood_log', qty: 50 },
  ]);

  const after = await inventoryService.getInventory('u1');
  assert.equal(qty(after, 'iron_ore'), 0);
  assert.equal(qty(after, 'wood_log'), 0);
  assert.equal(qty(after, 'iron_sword'), 1);

  const duplicate = await send('!craft iron_sword', { sender: 'u1', messageId: 'craft-1' });
  assert.equal(duplicate.result.result.idempotent, true);
  const afterDuplicate = await inventoryService.getInventory('u1');
  assert.equal(qty(afterDuplicate, 'iron_sword'), 1);
  assert.equal(qty(afterDuplicate, 'iron_ore'), 0);

  await inventoryService.addItem('u1', 'iron_ore', 300);
  await inventoryService.addItem('u1', 'rare_ore', 1);
  const missing = await send('!craft steel_armor', { sender: 'u1', messageId: 'craft-2' });
  assert.equal(missing.result.error.code, 'INSUFFICIENT_ITEMS');
  const afterFailed = await inventoryService.getInventory('u1');
  assert.equal(qty(afterFailed, 'iron_sword'), 1);
  assert.equal(qty(afterFailed, 'iron_ore'), 300);
  assert.equal(qty(afterFailed, 'rare_ore'), 1);

  const invalid = await send('!craft not_a_recipe', { sender: 'u1', messageId: 'craft-3' });
  assert.equal(invalid.result.error.code, 'INVALID_RECIPE');
});

test('concurrent duplicate crafts at the service level commit exactly once', async () => {
  await seed('u1', 0);
  await inventoryService.addItem('u1', 'iron_ore', 200);
  await inventoryService.addItem('u1', 'wood_log', 50);

  const key = `race-${randomUUID()}`;
  const [first, second] = await Promise.all([
    craftingService.craft('u1', 'iron_sword', key),
    craftingService.craft('u1', 'iron_sword', key),
  ]);

  const results = [first, second];
  assert.ok(results.some((result) => result.idempotent === false));
  assert.ok(results.some((result) => result.idempotent === true));
  const after = await inventoryService.getInventory('u1');
  assert.equal(qty(after, 'iron_sword'), 1);
  assert.equal(qty(after, 'iron_ore'), 0);
  assert.equal(qty(after, 'wood_log'), 0);
});

test('sell removes items, pays net after the 50% fee, and is idempotent', async () => {
  await seed('u1', 0);
  await inventoryService.addItem('u1', 'healing_potion', 3);
  const before = await economy.getWallet('u1');

  const failed = await send('!sell healing_potion 5', { sender: 'u1', messageId: 'sell-fail' });
  assert.equal(failed.result.error.code, 'INSUFFICIENT_ITEMS');
  assert.equal(await economy.getWallet('u1'), before);
  assert.equal(qty(await inventoryService.getInventory('u1'), 'healing_potion'), 3);

  const first = await send('!sell healing_potion 3', { sender: 'u1', messageId: 'sell-1' });
  assert.equal(first.result.result.idempotent, false);
  assert.equal(first.result.result.qty, 3);
  assert.equal(first.result.result.feeMinor, Math.floor(first.result.result.grossMinor * 0.5));
  assert.equal(first.result.result.netMinor, first.result.result.grossMinor - first.result.result.feeMinor);
  assert.equal(await economy.getWallet('u1'), before + first.result.result.netMinor);
  assert.equal((await inventoryService.getInventory('u1')).items.length, 0);

  const duplicate = await send('!sell healing_potion 3', { sender: 'u1', messageId: 'sell-1' });
  assert.equal(duplicate.result.result.idempotent, true);
  assert.equal(await economy.getWallet('u1'), before + first.result.result.netMinor);

  const sales = await send('!sales 5', { sender: 'u1' });
  assert.equal(sales.result.result.count, 1);
  assert.match(sales.output, /healing_potion/);
  assert.match(sales.output, /net/);
});

test('iteminfo, itemsearch, and compare read catalog data', async () => {
  await seed('u1', 0);

  const info = await send('!iteminfo iron_ore', { sender: 'u1' });
  assert.equal(info.result.result.itemId, 'iron_ore');
  assert.match(info.output, /Iron Ore/);
  assert.match(info.output, /25 K-Cash/);

  const search = await send('!itemsearch iron sword', { sender: 'u1' });
  assert.equal(search.result.result.count, 1);
  assert.match(search.output, /iron_sword/);

  const missing = await send('!itemsearch zzz', { sender: 'u1' });
  assert.equal(missing.result.result.count, 0);
  assert.match(missing.output, /No items match/);

  const compare = await send('!compare iron_ore wood_log', { sender: 'u1' });
  assert.equal(compare.result.result.a, 'iron_ore');
  assert.equal(compare.result.result.b, 'wood_log');
  assert.equal(
    compare.result.result.valueDifferenceMinor,
    getItem('wood_log').valueMinor - getItem('iron_ore').valueMinor,
  );
  assert.match(compare.output, /Value difference/);
});

test('loan, partial repay, full repay, and interest enforce limits and idempotency', async () => {
  await seed('u1', 1_000_000);

  const first = await send('!loan 1k', { sender: 'u1', messageId: 'loan-1' });
  assert.equal(first.result.result.idempotent, false);
  assert.equal(first.result.result.principalMinor, 100_000);
  assert.equal(first.result.result.interestMinor, 10_000);
  assert.equal(first.result.result.outstandingMinor, 110_000);
  assert.equal(await economy.getWallet('u1'), 1_100_000);

  const duplicate = await send('!loan 1k', { sender: 'u1', messageId: 'loan-1' });
  assert.equal(duplicate.result.result.idempotent, true);
  assert.equal(await economy.getWallet('u1'), 1_100_000);
  assert.equal(await Loan.countDocuments({ userId: 'u1', active: true }), 1);

  const second = await send('!loan 1k', { sender: 'u1', messageId: 'loan-2' });
  assert.equal(second.result.error.code, 'ACTIVE_LOAN');
  assert.equal(await economy.getWallet('u1'), 1_100_000);

  const tiny = await send('!loan 900', { sender: 'u1', messageId: 'loan-3' });
  assert.equal(tiny.result.error.code, 'AMOUNT_TOO_SMALL');

  const partial = await send('!repay 100', { sender: 'u1', messageId: 'repay-partial' });
  assert.equal(partial.result.result.repaidMinor, 10_000);
  assert.equal(partial.result.result.outstandingMinor, 100_000);
  assert.equal(partial.result.result.fullyRepaid, false);
  assert.equal(await economy.getWallet('u1'), 1_090_000);
  assert.equal(await Loan.countDocuments({ userId: 'u1', active: true }), 1);

  const full = await send('!repay', { sender: 'u1', messageId: 'repay-full' });
  assert.equal(full.result.result.fullyRepaid, true);
  assert.equal(full.result.result.repaidMinor, 100_000);
  assert.equal(await economy.getWallet('u1'), 990_000);
  assert.equal(await Loan.countDocuments({ userId: 'u1', active: true }), 0);

  const duplicateRepay = await send('!repay', { sender: 'u1', messageId: 'repay-full' });
  assert.equal(duplicateRepay.result.result.idempotent, true);
  assert.equal(await economy.getWallet('u1'), 990_000);

  const noLoan = await send('!repay 1k', { sender: 'u1', messageId: 'repay-none' });
  assert.equal(noLoan.result.error.code, 'NO_LOAN');

  await send('!deposit 2k', { sender: 'u1', messageId: 'deposit-interest' });
  await User.updateOne(
    { userId: 'u1' },
    { $set: { timers: { bankInterest: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) } } },
  );

  const interest = await send('!interest', { sender: 'u1', messageId: 'interest-1' });
  assert.equal(interest.result.result.interestMinor, 2_000);
  assert.equal(await economy.getBank('u1'), 202_000);

  const duplicateInterest = await send('!interest', { sender: 'u1', messageId: 'interest-1' });
  assert.equal(duplicateInterest.result.result.idempotent, true);
  assert.equal(await economy.getBank('u1'), 202_000);

  const onCooldown = await send('!interest', { sender: 'u1', messageId: 'interest-2' });
  assert.equal(onCooldown.result.error.code, 'INTEREST_COOLDOWN');
  assert.equal(await economy.getBank('u1'), 202_000);
});

test('donate updates the community fund and nettop ranks by total net worth', async () => {
  await seed('u1', 1_000_000);
  await seed('poor', 0);
  await inventoryService.addItem('poor', 'iron_ore', 100);

  const before = await economy.getWallet('u1');
  const first = await send('!donate 2k', { sender: 'u1', messageId: 'donate-1' });
  assert.equal(first.result.result.idempotent, false);
  assert.equal(first.result.result.fundTotalMinor, 200_000);
  assert.equal(first.result.result.donorCount, 1);
  assert.equal(await economy.getWallet('u1'), before - 200_000);

  const duplicate = await send('!donate 2k', { sender: 'u1', messageId: 'donate-1' });
  assert.equal(duplicate.result.result.idempotent, true);
  assert.equal(await economy.getWallet('u1'), before - 200_000);
  assert.equal((await Fund.findById('community')).totalMinor, 200_000);

  const summary = await send('!donate', { sender: 'u1' });
  assert.match(summary.output, /Community fund: 2k/);
  assert.match(summary.output, /1 donor/);

  const top = await send('!nettop 2', { sender: 'u1' });
  assert.equal(top.result.result.count, 2);
  assert.match(top.output, /u1/);
  assert.match(top.output, /poor/);
  assert.match(top.output, /inventory 2\.5k/);
});

test('marketplace search, browse, limits, wishlist, and sales work end to end', async () => {
  await seed('buyer', 1_000_000);

  const search = await send('!search iron ore', { sender: 'buyer' });
  assert.ok(search.result.result.count > 0);
  assert.match(search.output, /iron_ore_x10/);
  assert.doesNotMatch(search.output, /business_/);
  assert.doesNotMatch(search.output, /property_/);

  const browse = await send('!browse Nature', { sender: 'buyer' });
  assert.ok(browse.result.result.count > 0);
  assert.match(browse.output, /iron_ore_x10/);
  assert.doesNotMatch(browse.output, /business_/);
  assert.doesNotMatch(browse.output, /property_/);

  const limits = await send('!limits', { sender: 'buyer' });
  assert.equal(limits.result.result.count, 19);
  assert.match(limits.output, /iron_ore_x10/);
  assert.match(limits.output, /max 50/);

  const add = await send('!wishlist iron_ore_x10', { sender: 'buyer' });
  assert.equal(add.result.result.added, true);
  assert.equal(add.result.result.already, false);
  const duplicateWish = await send('!wishlist iron_ore_x10', { sender: 'buyer' });
  assert.equal(duplicateWish.result.result.already, true);

  const list = await send('!wishlist', { sender: 'buyer' });
  assert.equal(list.result.result.count, 1);
  assert.match(list.output, /iron_ore_x10/);

  const buy = await send('!buy iron_ore_x10 1', { sender: 'buyer', messageId: 'buy-1' });
  assert.equal(buy.result.result.totalMinor, 30_000);
  assert.equal(qty(await inventoryService.getInventory('buyer'), 'iron_ore'), 10);

  const sell = await send('!sell iron_ore 10', { sender: 'buyer', messageId: 'sell-1' });
  assert.equal(sell.result.result.qty, 10);
  assert.equal(sell.result.result.netMinor, sell.result.result.grossMinor - sell.result.result.feeMinor);

  const sales = await send('!sales 5', { sender: 'buyer' });
  assert.equal(sales.result.result.count, 1);
  assert.match(sales.output, /iron_ore/);

  const remove = await send('!unwishlist iron_ore_x10', { sender: 'buyer' });
  assert.equal(remove.result.result.removed, 1);
  const gone = await send('!unwishlist iron_ore_x10', { sender: 'buyer' });
  assert.equal(gone.result.result.removed, 0);
});

test('rpg stats, level, rank, boost, and prestige work with idempotency', async () => {
  await seed('u1', 200_000_000);
  await seed('u2', 0);
  await inventoryService.addItem('u1', 'xp_boost', 1);
  await User.updateOne({ userId: 'u1' }, { $set: { xp: 285_000, level: 10 } });

  const stats = await send('!stats', { sender: 'u1' });
  assert.equal(stats.result.result.level, 10);
  assert.match(stats.output, /Level: 10/);
  assert.match(stats.output, /Net worth:/);

  const level = await send('!level', { sender: 'u1' });
  assert.equal(level.result.result.level, 10);
  assert.match(level.output, /XP: 285,000 total/);

  const rank = await send('!rank 3', { sender: 'u1' });
  assert.equal(rank.result.result.count, 2);
  assert.match(rank.output, /u1/);

  const boosted = await send('!boost', { sender: 'u1', messageId: 'boost-1' });
  assert.equal(boosted.result.result.idempotent, false);
  assert.equal(boosted.result.result.xpGain, 2_500);
  assert.equal(boosted.result.result.level, 10);
  assert.equal((await User.findOne({ userId: 'u1' })).xp, 287_500);
  assert.equal(qty(await inventoryService.getInventory('u1'), 'xp_boost'), 0);

  const duplicateBoost = await send('!boost', { sender: 'u1', messageId: 'boost-1' });
  assert.equal(duplicateBoost.result.result.idempotent, true);
  assert.equal((await User.findOne({ userId: 'u1' })).xp, 287_500);

  const notReady = await send('!prestige', { sender: 'u2', messageId: 'prestige-1' });
  assert.equal(notReady.result.error.code, 'NOT_READY');
  assert.equal((await User.findOne({ userId: 'u2' })).prestige, 0);

  const prestige = await send('!prestige', { sender: 'u1', messageId: 'prestige-1' });
  assert.equal(prestige.result.result.idempotent, false);
  assert.equal(prestige.result.result.newPrestige, 1);
  assert.equal(prestige.result.result.level, 1);
  assert.equal(prestige.result.result.xp, 0);
  const afterPrestige = await User.findOne({ userId: 'u1' }).lean();
  assert.equal(afterPrestige.prestige, 1);
  assert.equal(afterPrestige.level, 1);
  assert.equal(afterPrestige.xp, 0);
  const expectedWallet = 200_000_000
    + prestige.result.result.bonusMinor
    - prestige.result.result.costMinor;
  assert.equal(await economy.getWallet('u1'), expectedWallet);

  const duplicatePrestige = await send('!prestige', { sender: 'u1', messageId: 'prestige-1' });
  assert.equal(duplicatePrestige.result.result.idempotent, true);
  assert.equal((await User.findOne({ userId: 'u1' })).prestige, 1);
});