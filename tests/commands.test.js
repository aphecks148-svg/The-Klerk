'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const RewardClaim = require('../models/RewardClaim');
const MoneyTransfer = require('../models/MoneyTransfer');
const InventoryItem = require('../models/InventoryItem');
const ItemTransfer = require('../models/ItemTransfer');
const Purchase = require('../models/Purchase');

const economy = require('../services/economyService');
const playerService = require('../services/playerService');
const inventoryService = require('../services/inventoryService');
const marketplace = require('../services/marketplaceService');

const { buildCommandRegistry } = require('../commands');
const { parseMoneyToMinor } = require('../core/money');
const { CommandRegistry, createRegistry, CATEGORIES } = require('../core/commandRegistry');
const { CooldownStore } = require('../core/cooldowns');
const { createRouter } = require('../core/router');
const { createGateway } = require('../core/gateway');

const silentLogger = { info() {}, warn() {}, error() {} };

let replset;
let clock = 1_700_000_000_000;
let seq = 0;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([
    User.init(),
    Transaction.init(),
    RewardClaim.init(),
    MoneyTransfer.init(),
    InventoryItem.init(),
    ItemTransfer.init(),
    Purchase.init(),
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
    RewardClaim.deleteMany({}),
    MoneyTransfer.deleteMany({}),
    InventoryItem.deleteMany({}),
    ItemTransfer.deleteMany({}),
    Purchase.deleteMany({}),
  ]);
  clock = 1_700_000_000_000;
  seq = 0;
});

async function seed(userId, minor) {
  await playerService.ensurePlayer(userId, userId);
  if (minor > 0) {
    await economy.credit(userId, minor, { idempotencyKey: `seed-${userId}-${randomUUID()}` });
  }
}

function freshRouter(overrides = {}) {
  const registry = overrides.registry || buildCommandRegistry();
  const cooldowns = new CooldownStore({ now: () => clock });
  const router = createRouter({
    registry,
    cooldowns,
    logger: silentLogger,
    ownerIds: overrides.ownerIds || ['owner'],
    adminIds: overrides.adminIds || ['admin'],
    moderatorIds: overrides.moderatorIds || ['mod'],
  });
  return { router, cooldowns };
}

async function send(router, text, options = {}) {
  if (options.tick !== false) clock += 60_000;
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

function definition(overrides = {}) {
  return {
    name: 'sample',
    aliases: [],
    category: 'economy',
    description: 'Sample command.',
    usage: '!sample',
    permission: 'player',
    cooldownMs: 0,
    handler: async (ctx) => ({ ok: true }),
    ...overrides,
  };
}

test('production registry has exactly 15 categories and no duplicate identities', () => {
  const registry = buildCommandRegistry();
  assert.equal(CATEGORIES.length, 15);
  assert.equal(new Set(CATEGORIES.map((category) => category.id)).size, 15);
  assert.equal(registry.categories().length, 15);
  assert.equal(registry.list().length, 300);
  assert.equal(registry.categories().reduce((sum, category) => sum + category.commandCount, 0), registry.list().length);

  const names = new Set();
  const aliases = new Set();
  for (const command of registry.list()) {
    assert.equal(names.has(command.name), false, `duplicate command ${command.name}`);
    names.add(command.name);
    for (const alias of command.aliases) {
      assert.equal(aliases.has(alias), false, `duplicate alias ${alias}`);
      aliases.add(alias);
    }
    assert.ok(command.description.length > 0);
    assert.ok(command.usage.length > 0);
    assert.ok(['player', 'moderator', 'admin', 'owner'].includes(command.permission));
    assert.ok(Number.isSafeInteger(command.cooldownMs) && command.cooldownMs >= 0);
    assert.equal(typeof command.handler, 'function');
  }

  assert.equal(registry.byCategory('economy').length, 24);
  assert.equal(registry.byCategory('inventory').length, 22);
  assert.equal(registry.byCategory('marketplace').length, 20);
  assert.equal(registry.byCategory('rpg').length, 20);
  assert.equal(registry.byCategory('system').length, 15);
  assert.equal(registry.byCategory('pets').length, 23);
  assert.equal(registry.byCategory('business').length, 20);
  assert.equal(registry.byCategory('property').length, 22);
  assert.equal(registry.byCategory('nature').length, 21);
  assert.equal(registry.byCategory('gta').length, 20);
  assert.equal(registry.byCategory('combat').length, 20);
  assert.equal(registry.byCategory('quests').length, 20);
  assert.equal(registry.byCategory('casino').length, 20);
  assert.equal(registry.byCategory('social').length, 22);
  assert.equal(registry.byCategory('media').length, 11);
  for (const category of registry.categories()) {
    assert.ok(category.commandCount > 0, `category ${category.id} has no commands`);
  }
});

test('marketplace catalog never contains Business Empire or Properties & Real Estate', () => {
  const { PRODUCTS } = require('../data/marketplaceCatalog');
  const { getItem } = require('../data/itemCatalog');
  const products = Object.values(PRODUCTS);
  assert.equal(products.length, 19);
  for (const product of products) {
    const item = getItem(product.itemId);
    assert.ok(item, `missing catalog item ${product.itemId}`);
    assert.notEqual(item.category, 'Business Empire');
    assert.notEqual(item.category, 'Properties & Real Estate');
    assert.ok(!product.productId.startsWith('business_'));
    assert.ok(!product.productId.startsWith('property_'));
  }
});

test('registry rejects duplicate commands, aliases, categories, permissions, and cooldowns', () => {
  assert.throws(() => createRegistry([definition(), definition()]), /Duplicate command/);
  assert.throws(
    () => createRegistry([definition(), definition({ name: 'other', aliases: ['sample'] })]),
    /Duplicate alias/,
  );
  assert.throws(() => createRegistry([definition({ category: 'nope' })]), /Unknown category/);
  assert.throws(() => createRegistry([definition({ permission: 'owner ' })]), /Invalid permission/);
  assert.throws(() => createRegistry([definition({ cooldownMs: -1 })]), /Invalid cooldown/);
  assert.throws(() => createRegistry([definition({ handler: 'nope' })]), /must have a handler/);
  assert.throws(() => createRegistry([definition({ usage: '' })]), /must have a usage/);
});

test('router routes aliases, replies, and reports unknown commands', async () => {
  const { router } = freshRouter();
  const bal = await send(router, '!bal');
  assert.equal(bal.result.handled, true);
  assert.equal(bal.result.command, 'balance');
  assert.match(bal.output, /Wallet:/);

  const unknown = await send(router, '!does-not-exist');
  assert.equal(unknown.result.handled, true);
  assert.equal(unknown.result.known, false);
  assert.match(unknown.output, /Unknown command/);

  const plain = await send(router, 'hello there');
  assert.equal(plain.result.handled, false);
  assert.equal(plain.result.reason, 'not_command');
});

test('router enforces player, moderator, admin, and owner permissions', async () => {
  const registry = createRegistry([
    definition({ name: 'adminonly', permission: 'admin' }),
    definition({ name: 'modonly', permission: 'moderator' }),
  ]);
  const { router } = freshRouter({ registry });

  const player = await send(router, '!adminonly', { sender: 'u1' });
  assert.equal(player.result.denied, true);
  assert.match(player.output, /do not have permission/);

  const mod = await send(router, '!modonly', { sender: 'mod' });
  assert.equal(mod.result.handled, true);
  assert.equal(mod.result.denied, undefined);

  const admin = await send(router, '!adminonly', { sender: 'admin' });
  assert.equal(admin.result.handled, true);

  const owner = await send(router, '!adminonly', { sender: 'owner' });
  assert.equal(owner.result.handled, true);
});

test('router enforces per-sender cooldowns without blocking other players', async () => {
  const { router } = freshRouter();
  const first = await send(router, '!ping', { tick: false });
  assert.equal(first.result.handled, true);
  assert.equal(first.output, 'pong');

  const cooled = await send(router, '!ping', { tick: false });
  assert.equal(cooled.result.cooledDown, true);
  assert.match(cooled.output, /Slow down/);
  assert.equal(cooled.replies.length, 1);

  const other = await send(router, '!ping', { tick: false, sender: 'u2' });
  assert.equal(other.result.handled, true);
  assert.equal(other.output, 'pong');

  clock += 2000;
  const after = await send(router, '!ping', { tick: false });
  assert.equal(after.result.handled, true);
  assert.equal(after.output, 'pong');
});

test('balance, deposit, withdraw, and transfer move money atomically and idempotently', async () => {
  await seed('u1', 2_000_000);
  await seed('u2', 0);
  const { router } = freshRouter();

  const initial = await send(router, '!balance', { sender: 'u1' });
  assert.match(initial.output, /20k K-Cash/);

  const deposit = await send(router, '!deposit 2k', { sender: 'u1', messageId: 'deposit-1' });
  assert.equal(deposit.result.result.idempotent, false);
  assert.match(deposit.output, /Deposited 2k K-Cash/);
  assert.equal(await economy.getWallet('u1'), 1_800_000);
  assert.equal(await economy.getBank('u1'), 200_000);

  const duplicateDeposit = await send(router, '!deposit 2k', { sender: 'u1', messageId: 'deposit-1' });
  assert.equal(duplicateDeposit.result.result.idempotent, true);
  assert.equal(await economy.getWallet('u1'), 1_800_000);
  assert.equal(await economy.getBank('u1'), 200_000);

  const withdraw = await send(router, '!withdraw 500', { sender: 'u1' });
  assert.equal(await economy.getWallet('u1'), 1_850_000);
  assert.equal(await economy.getBank('u1'), 150_000);
  assert.match(withdraw.output, /Withdrew 500 K-Cash/);

  const transfer = await send(router, '!transfer u2 10k', { sender: 'u1', messageId: 'transfer-1' });
  assert.equal(transfer.result.result.idempotent, false);
  assert.match(transfer.output, /Sent 10k K-Cash/);
  assert.equal(await economy.getWallet('u1'), 850_000);
  assert.equal(await economy.getWallet('u2'), 1_000_000);

  const duplicateTransfer = await send(router, '!transfer u2 10k', {
    sender: 'u1',
    messageId: 'transfer-1',
  });
  assert.equal(duplicateTransfer.result.result.idempotent, true);
  assert.equal(await economy.getWallet('u1'), 850_000);
  assert.equal(await economy.getWallet('u2'), 1_000_000);
  assert.equal(await MoneyTransfer.countDocuments({}), 1);
});

test('insufficient transfer funds leave balances, ledger, and transfer record untouched', async () => {
  await seed('u1', 1_000_000);
  await seed('u2', 0);
  const { router } = freshRouter();

  const failed = await send(router, '!transfer u2 1m', { sender: 'u1' });
  assert.equal(failed.result.error.code, 'INSUFFICIENT_FUNDS');
  assert.match(failed.output, /Not enough wallet balance/);
  assert.equal(await economy.getWallet('u1'), 1_000_000);
  assert.equal(await economy.getWallet('u2'), 0);
  assert.equal(await MoneyTransfer.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'pay' }), 0);
});

test('inventory command lists stacks, use consumes consumables, and repair fixes tools', async () => {
  await seed('u1', 0);
  await inventoryService.addItem('u1', 'healing_potion', 3);
  await inventoryService.addItem('u1', 'iron_sword', 1);
  const { router } = freshRouter();

  const list = await send(router, '!inventory', { sender: 'u1' });
  assert.match(list.output, /healing_potion/);
  assert.match(list.output, /iron_sword/);
  assert.match(list.output, /x3/);

  const usePotion = await send(router, '!use healing_potion', { sender: 'u1' });
  assert.match(usePotion.output, /Consumed 1 Healing Potion/);
  const afterPotion = await inventoryService.getInventory('u1');
  assert.equal(afterPotion.items.find((item) => item.itemId === 'healing_potion').qty, 2);

  const useSword = await send(router, '!use iron_sword', { sender: 'u1' });
  assert.match(useSword.output, /Durability: 99\/100/);
  const afterUse = await inventoryService.getInventory('u1');
  const sword = afterUse.items.find((item) => item.itemId === 'iron_sword');
  assert.equal(sword.durability, 99);
  assert.equal(sword.broken, false);

  const repairSword = await send(router, '!repair iron_sword', { sender: 'u1' });
  assert.match(repairSword.output, /100\/100/);
  const afterRepair = await inventoryService.getInventory('u1');
  assert.equal(afterRepair.items.find((item) => item.itemId === 'iron_sword').durability, 100);

  const tooMany = await send(router, '!drop healing_potion 999', { sender: 'u1' });
  assert.equal(tooMany.result.error.code, 'INSUFFICIENT_ITEMS');
  assert.match(tooMany.output, /Not enough Healing Potion/);
  const afterDrop = await inventoryService.getInventory('u1');
  assert.equal(afterDrop.items.find((item) => item.itemId === 'healing_potion').qty, 2);

  const refuelNonVehicle = await send(router, '!refuel healing_potion', { sender: 'u1' });
  assert.equal(refuelNonVehicle.result.error.code, 'NOT_VEHICLE');
});

test('marketplace lists, buys atomically, rejects insufficient funds, and records history', async () => {
  await seed('buyer', 1_000_000);
  await seed('poor', 10_000);
  const { router } = freshRouter();

  const list = await send(router, '!market', { sender: 'buyer' });
  assert.equal(list.result.result.count, 19);
  assert.match(list.output, /iron_ore_x10/);
  assert.doesNotMatch(list.output, /business_/);
  assert.doesNotMatch(list.output, /property_/);

  const buy = await send(router, '!buy iron_ore_x10 2', { sender: 'buyer', messageId: 'buy-1' });
  assert.equal(buy.result.result.idempotent, false);
  assert.equal(buy.result.result.totalMinor, 60_000);
  assert.equal(await economy.getWallet('buyer'), 940_000);
  const buyerItems = await inventoryService.getInventory('buyer');
  assert.equal(buyerItems.items.find((item) => item.itemId === 'iron_ore').qty, 20);

  const duplicate = await send(router, '!buy iron_ore_x10 2', {
    sender: 'buyer',
    messageId: 'buy-1',
  });
  assert.equal(duplicate.result.result.idempotent, true);
  assert.equal(await economy.getWallet('buyer'), 940_000);
  assert.equal(await Purchase.countDocuments({ buyerId: 'buyer' }), 1);
  assert.equal(await inventoryService.getInventory('buyer').then((data) => data.items.find((item) => item.itemId === 'iron_ore').qty), 20);

  const poorBuy = await send(router, '!buy iron_ore_x10 50', { sender: 'poor' });
  assert.equal(poorBuy.result.error.code, 'INSUFFICIENT_FUNDS');
  assert.equal(await economy.getWallet('poor'), 10_000);
  assert.equal(await Purchase.countDocuments({ buyerId: 'poor' }), 0);
  assert.equal((await inventoryService.getInventory('poor')).items.length, 0);

  const history = await send(router, '!history 5', { sender: 'buyer' });
  assert.match(history.output, /iron_ore_x10/);
  assert.match(history.output, /600 K-Cash/);
});

test('amount parser treats bare numbers as K-Cash and suffixes as multipliers', () => {
  assert.equal(parseMoneyToMinor('100'), 10_000);
  assert.equal(parseMoneyToMinor('2k'), 200_000);
  assert.equal(parseMoneyToMinor('500k'), 50_000_000);
  assert.equal(parseMoneyToMinor('1m'), 100_000_000);
  assert.equal(parseMoneyToMinor('1,000'), 100_000);
  assert.throws(() => parseMoneyToMinor('0'), /positive/);
  assert.throws(() => parseMoneyToMinor('abc'), /Invalid amount/);
  assert.throws(() => parseMoneyToMinor('-5'), /Invalid amount/);
});

test('invalid amounts and missing arguments are rejected without writes', async () => {
  await seed('u1', 1_000_000);
  const { router } = freshRouter();

  const badAmount = await send(router, '!deposit abc', { sender: 'u1' });
  assert.match(badAmount.output, /Invalid amount/);
  assert.equal(await economy.getWallet('u1'), 1_000_000);
  assert.equal(await economy.getBank('u1'), 0);

  const missing = await send(router, '!deposit', { sender: 'u1' });
  assert.match(missing.output, /Usage: !deposit <amount>/);
  assert.equal(await economy.getWallet('u1'), 1_000_000);
  assert.equal(await economy.getBank('u1'), 0);
});

test('help and commands expose all categories and category details', async () => {
  await seed('u1', 0);
  const { router } = freshRouter();

  const all = await send(router, '!help', { sender: 'u1' });
  assert.equal(all.result.result.categories, 15);
  for (const name of ['Economy & Banking', 'RPG & Progression', 'Pets & Companions', 'Nature & Resources', 'GTA & Vehicles', 'Combat & Equipment', 'Quests & Missions', 'Central Marketplace', 'Inventory & Crafting', 'Business Empire', 'Properties & Real Estate', 'Casino & Games', 'Social & Community', 'AI, Media & Utilities', 'Group, Admin & System']) {
    assert.match(all.output, new RegExp(name.replace(/[&]/g, '&')));
  }

  const economyHelp = await send(router, '!help economy', { sender: 'u1' });
  assert.match(economyHelp.output, /Economy & Banking/);
  assert.match(economyHelp.output, /!balance/);
  assert.match(economyHelp.output, /!deposit/);

  const list = await send(router, '!commands', { sender: 'u1' });
  assert.match(list.output, /economy: 24/);
  assert.match(list.output, /inventory: 22/);
  assert.match(list.output, /marketplace: 20/);
});

test('profile and inventory value commands read live state', async () => {
  await seed('u1', 1_234_567);
  await inventoryService.addItem('u1', 'iron_ore', 5);
  const { router } = freshRouter();

  const profile = await send(router, '!profile', { sender: 'u1' });
  assert.match(profile.output, /Level: 1/);
  assert.match(profile.output, /12\.35k K-Cash/);
  assert.match(profile.output, /Total: 12\.35k K-Cash/);

  const value = await send(router, '!value', { sender: 'u1' });
  assert.match(value.output, /Inventory value:/);
});

test('gateway dispatches normalized WhatsApp events and ignores non-commands and own messages', async () => {
  await seed('u1', 1_000_000);
  const sent = [];
  const gateway = createGateway({
    registry: buildCommandRegistry(),
    cooldowns: new CooldownStore({ now: () => clock }),
    logger: silentLogger,
    send: async (chatId, text) => sent.push({ chatId, text }),
  });

  const ping = await gateway.handleEvent({
    body: '!ping',
    sender: 'u1',
    chat: 'c1',
    id: 'wa-m1',
    fromMe: false,
  });
  assert.equal(ping.handled, true);
  assert.equal(ping.command, 'ping');
  assert.deepEqual(sent, [{ chatId: 'c1', text: 'pong' }]);

  const help = await gateway.handleEvent({
    body: '!help',
    sender: 'u1',
    chat: 'c1',
    id: 'wa-m2',
    fromMe: false,
  });
  assert.equal(help.handled, true);
  assert.match(sent.at(-1).text, /15 command categories/);

  const plain = await gateway.handleEvent({
    body: 'hello',
    sender: 'u1',
    chat: 'c1',
    id: 'wa-m3',
    fromMe: false,
  });
  assert.equal(plain.handled, false);
  assert.equal(plain.reason, 'not_command');

  const own = await gateway.handleEvent({
    body: '!ping',
    sender: 'u1',
    chat: 'c1',
    id: 'wa-m4',
    fromMe: true,
  });
  assert.equal(own.handled, false);
  assert.equal(own.reason, 'from_me');
  assert.equal(sent.length, 2);
});