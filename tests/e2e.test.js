'use strict';

/**
 * End-to-end tests: a normalized WhatsApp event enters the real gateway, which
 * routes it to the real registry/router and the real gameplay services against
 * MongoDB. The suite proves category coverage, atomic writes, one-roll
 * semantics, duplicate redelivery, and concurrent duplicate messages.
 */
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
const Pet = require('../models/Pet');
const Activity = require('../models/Activity');
const NatureState = require('../models/NatureState');
const QuestClaim = require('../models/QuestClaim');
const SocialLink = require('../models/SocialLink');
const Business = require('../models/Business');
const Property = require('../models/Property');
const IncomeClaim = require('../models/IncomeClaim');

const economy = require('../services/economyService');
const playerService = require('../services/playerService');
const inventoryService = require('../services/inventoryService');
const businessCatalog = require('../data/businessCatalog');
const propertyCatalog = require('../data/propertyCatalog');

const { buildCommandRegistry } = require('../commands');
const { CooldownStore } = require('../core/cooldowns');
const { createGateway } = require('../core/gateway');

const silentLogger = { info() {}, warn() {}, error() {} };

let replset;
let clock = 1_700_000_000_000;
let seq = 0;
const registry = buildCommandRegistry();
const cooldowns = new CooldownStore({ now: () => clock });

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
    Pet.init(),
    Activity.init(),
    NatureState.init(),
    QuestClaim.init(),
    SocialLink.init(),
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
    RewardClaim.deleteMany({}),
    MoneyTransfer.deleteMany({}),
    InventoryItem.deleteMany({}),
    ItemTransfer.deleteMany({}),
    Purchase.deleteMany({}),
    Pet.deleteMany({}),
    Activity.deleteMany({}),
    NatureState.deleteMany({}),
    QuestClaim.deleteMany({}),
    SocialLink.deleteMany({}),
    Business.deleteMany({}),
    Property.deleteMany({}),
    IncomeClaim.deleteMany({}),
  ]);
  clock = 1_700_000_000_000;
  seq = 0;
});

async function seed(userId, minor = 10_000_000_000_000) {
  await playerService.ensurePlayer(userId, userId);
  if (minor > 0) {
    await economy.credit(userId, minor, { idempotencyKey: `seed-${userId}-${randomUUID()}` });
  }
}

async function send(text, options = {}) {
  if (options.tick !== false) clock += 60_000;
  const replies = [];
  const gateway = createGateway({
    registry,
    cooldowns,
    logger: silentLogger,
    send: async (chatId, reply) => replies.push(reply),
  });
  const result = await gateway.handleEvent({
    body: text,
    sender: options.sender || 'e2e',
    chat: options.chat || 'c1',
    id: options.id || `m${++seq}`,
    fromMe: Boolean(options.fromMe),
  });
  return { result, output: replies.join('\n'), replies };
}

async function wallet(userId) {
  return economy.getWallet(userId);
}

async function itemQty(userId, itemId) {
  const item = await InventoryItem.findOne({ userId, itemId }).lean();
  return item ? item.qty : 0;
}

test('full player journey spans all 15 categories through the gateway', async () => {
  await seed('e2e');
  await seed('e2e-friend', 0);
  await inventoryService.addItem('e2e', 'media_credit', 1);

  const start = await wallet('e2e');

  // Group, Admin & System.
  const help = await send('!help', { sender: 'e2e' });
  assert.equal(help.result.result.categories, 15);

  // Central Marketplace (Business/Property are not products).
  const market = await send('!market', { sender: 'e2e' });
  assert.equal(market.result.result.count, 19);
  assert.match(market.output, /iron_sword_x1/);
  assert.doesNotMatch(market.output, /business_/);
  assert.doesNotMatch(market.output, /property_/);

  // Inventory & Crafting + Central Marketplace checkout.
  const buyOre = await send('!buy iron_ore_x10 2', { sender: 'e2e', id: 'e2e-buy-ore' });
  assert.equal(buyOre.result.result.idempotent, false);
  assert.equal(buyOre.result.result.totalMinor, 60_000);
  assert.equal(await wallet('e2e'), start - 60_000);
  assert.equal(await itemQty('e2e', 'iron_ore'), 20);

  const duplicateBuy = await send('!buy iron_ore_x10 2', { sender: 'e2e', id: 'e2e-buy-ore' });
  assert.equal(duplicateBuy.result.result.idempotent, true);
  assert.equal(await wallet('e2e'), start - 60_000);
  assert.equal(await Purchase.countDocuments({ buyerId: 'e2e' }), 1);

  // RPG & Progression, Combat & Equipment, Inventory.
  await send('!buy iron_sword_x1', { sender: 'e2e', id: 'e2e-buy-sword' });
  assert.equal(await itemQty('e2e', 'iron_sword'), 1);

  const beforeFight = await wallet('e2e');
  const fight = await send('!fight goblin', { sender: 'e2e', id: 'e2e-fight-1' });
  assert.match(fight.output, /Fight complete/);
  assert.match(fight.output, /Sword durability: 99/);
  assert.ok((await wallet('e2e')) > beforeFight, 'fight must pay the rolled prize');
  assert.equal(await InventoryItem.findOne({ userId: 'e2e', itemId: 'iron_sword' }).then((d) => d.durability), 99);
  assert.equal(await Activity.countDocuments({ userId: 'e2e', activity: 'fight' }), 1);

  const afterFight = await wallet('e2e');
  const duplicateFight = await send('!fight goblin', { sender: 'e2e', id: 'e2e-fight-1' });
  assert.match(duplicateFight.output, /Repeat fight detected/);
  assert.equal(await wallet('e2e'), afterFight);
  assert.equal(await Activity.countDocuments({ userId: 'e2e', activity: 'fight' }), 1);

  // Pets & Companions.
  const beforeKitten = await wallet('e2e');
  const adopt = await send('!adoptpet kitten', { sender: 'e2e', id: 'e2e-adopt' });
  assert.match(adopt.output, /Pet adopted/);
  assert.equal(await Pet.countDocuments({ userId: 'e2e', petId: 'kitten' }), 1);
  assert.equal(await wallet('e2e'), beforeKitten - 8_000_000);

  const beforeFeed = await wallet('e2e');
  const feed = await send('!feedpet kitten', { sender: 'e2e', id: 'e2e-feed' });
  assert.match(feed.output, /Pet fed/);
  assert.equal(await wallet('e2e'), beforeFeed - 150_000);
  const pet = await Pet.findOne({ userId: 'e2e', petId: 'kitten' }).lean();
  assert.ok(pet.xp > 0);

  // Business Empire (service-owned asset, not a marketplace product).
  const beforeBiz = await wallet('e2e');
  const buyBiz = await send('!buybusiness mine', { sender: 'e2e', id: 'e2e-biz' });
  assert.match(buyBiz.output, /Business purchased/);
  assert.equal(await Business.countDocuments({ userId: 'e2e', assetId: 'mine' }), 1);
  assert.equal(await wallet('e2e'), beforeBiz - 5_000_000);
  const duplicateBiz = await send('!buybusiness mine', { sender: 'e2e', id: 'e2e-biz' });
  assert.match(duplicateBiz.output, /Repeat purchase detected/);
  assert.equal(await wallet('e2e'), beforeBiz - 5_000_000);

  const bizRate = businessCatalog.incomePerHourFor('mine', 1);
  await Business.updateOne(
    { userId: 'e2e', assetId: 'mine' },
    { $set: { lastCollectedAt: new Date(Date.now() - 2 * 3600000) } },
  );
  const beforeBizIncome = await wallet('e2e');
  const collectBiz = await send('!collectbusiness mine', { sender: 'e2e', id: 'e2e-biz-collect' });
  assert.match(collectBiz.output, /Collected .* from mine/);
  const bizIncome = await wallet('e2e') - beforeBizIncome;
  assert.ok(bizIncome >= bizRate * 2 && bizIncome < bizRate * 3, `business income ${bizIncome} outside 2h range`);
  assert.equal(await IncomeClaim.countDocuments({ userId: 'e2e', ownerType: 'business', assetId: 'mine' }), 1);

  // Properties & Real Estate (also outside the marketplace).
  const beforeProp = await wallet('e2e');
  const buyProp = await send('!buyproperty apartment', { sender: 'e2e', id: 'e2e-prop' });
  assert.match(buyProp.output, /Property purchased/);
  assert.equal(await Property.countDocuments({ userId: 'e2e', assetId: 'apartment' }), 1);
  assert.equal(await wallet('e2e'), beforeProp - 15_000_000);

  const propRate = propertyCatalog.incomePerHourFor('apartment', 1);
  await Property.updateOne(
    { userId: 'e2e', assetId: 'apartment' },
    { $set: { lastCollectedAt: new Date(Date.now() - 3600000) } },
  );
  const beforePropIncome = await wallet('e2e');
  const collectProp = await send('!collectproperty apartment', { sender: 'e2e', id: 'e2e-prop-collect' });
  assert.match(collectProp.output, /Collected .* from apartment/);
  const propIncome = await wallet('e2e') - beforePropIncome;
  assert.ok(propIncome >= propRate && propIncome < propRate * 2, `property income ${propIncome} outside 1h range`);
  assert.equal(await IncomeClaim.countDocuments({ userId: 'e2e', ownerType: 'property', assetId: 'apartment' }), 1);

  // Quests & Missions: buy ingredients, claim once, replay cannot pay twice.
  await send('!buy wood_log_x10 1', { sender: 'e2e', id: 'e2e-buy-wood' });
  assert.equal(await itemQty('e2e', 'wood_log'), 10);
  const beforeQuest = await wallet('e2e');
  const claimQuest = await send('!claimquest wood_delivery', { sender: 'e2e', id: 'e2e-quest-1' });
  assert.match(claimQuest.output, /Claimed wood_delivery/);
  assert.equal(await QuestClaim.countDocuments({ userId: 'e2e', questId: 'wood_delivery' }), 1);
  assert.equal(await itemQty('e2e', 'wood_log'), 6);
  assert.ok((await wallet('e2e')) >= beforeQuest - 15_000, 'quest may consume items but must not charge cash');
  const afterQuest = await wallet('e2e');

  const replayQuest = await send('!claimquest wood_delivery', { sender: 'e2e', id: 'e2e-quest-2' });
  assert.match(replayQuest.output, /already claimed/);
  assert.equal(await wallet('e2e'), afterQuest);
  assert.equal(await QuestClaim.countDocuments({ userId: 'e2e', questId: 'wood_delivery' }), 1);

  // Casino & Games: one roll per spin, duplicate never pays twice.
  const beforeCasino = await wallet('e2e');
  const spin = await send('!playcasino lucky_seven 100', { sender: 'e2e', id: 'e2e-casino' });
  assert.match(spin.output, /Spin complete/);
  const casinoDelta = (await wallet('e2e')) - beforeCasino;
  assert.ok(casinoDelta === -10_000 || casinoDelta === 340_000, `unexpected casino delta ${casinoDelta}`);
  const afterSpin = await wallet('e2e');
  assert.equal(await Activity.countDocuments({ userId: 'e2e', activity: 'casino.lucky_seven' }), 1);
  const duplicateSpin = await send('!playcasino lucky_seven 100', { sender: 'e2e', id: 'e2e-casino' });
  assert.match(duplicateSpin.output, /Repeat spin detected/);
  assert.equal(await wallet('e2e'), afterSpin);
  assert.equal(await Activity.countDocuments({ userId: 'e2e', activity: 'casino.lucky_seven' }), 1);

  // Social & Community: undirected friend and exactly-once gift.
  const friend = await send('!friend e2e-friend', { sender: 'e2e', id: 'e2e-friend' });
  assert.match(friend.output, /Friendship established/);
  assert.equal(await SocialLink.countDocuments({ $or: [{ userA: 'e2e', userB: 'e2e-friend' }, { userA: 'e2e-friend', userB: 'e2e' }] }), 1);

  const beforeGift = await wallet('e2e');
  const gift = await send('!gift e2e-friend iron_ore 5', { sender: 'e2e', id: 'e2e-gift' });
  assert.match(gift.output, /Gifted 5 iron_ore/);
  assert.equal(await itemQty('e2e', 'iron_ore'), 15);
  assert.equal(await itemQty('e2e-friend', 'iron_ore'), 5);
  const duplicateGift = await send('!gift e2e-friend iron_ore 5', { sender: 'e2e', id: 'e2e-gift' });
  assert.match(duplicateGift.output, /Repeat gift/);
  assert.equal(await wallet('e2e'), beforeGift);
  assert.equal(await itemQty('e2e', 'iron_ore'), 15);
  assert.equal(await itemQty('e2e-friend', 'iron_ore'), 5);

  // AI, Media & Utilities: one credit per accepted prompt, deterministic card.
  const media = await send('!generatemedia e2e prompt', { sender: 'e2e', id: 'e2e-media' });
  assert.match(media.output, /Local card/);
  assert.match(media.output, /Media credits left: 0/);
  assert.equal(await Activity.countDocuments({ userId: 'e2e', activity: 'media.generate' }), 1);
  const duplicateMedia = await send('!generatemedia e2e prompt', { sender: 'e2e', id: 'e2e-media' });
  assert.match(duplicateMedia.output, /Repeat generation/);
  assert.equal(await Activity.countDocuments({ userId: 'e2e', activity: 'media.generate' }), 1);

  const util = await send('!utility sha256 hello', { sender: 'e2e', id: 'e2e-util' });
  assert.match(util.output, /sha256: 2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824/);

  // Inventory & Crafting and Central Marketplace history reflect the same state.
  const inventory = await send('!inventory', { sender: 'e2e' });
  assert.match(inventory.output, /iron_ore/);
  assert.match(inventory.output, /iron_sword/);
  const history = await send('!history 5', { sender: 'e2e', id: 'e2e-history' });
  assert.match(history.output, /iron_ore_x10/);
  assert.match(history.output, /iron_sword_x1/);
  assert.match(history.output, /wood_log_x10/);

  const finalWallet = await wallet('e2e');
  assert.ok(finalWallet > 0);
  assert.ok(finalWallet < start, 'journey must net a cost from the wallet');
});

test('concurrent duplicate messages through the gateway charge and pay exactly once', async () => {
  await seed('race');
  await inventoryService.addItem('race', 'iron_sword', 1);

  // Fixed clock: both calls pass the per-sender cooldown and race on the
  // database, which is what idempotency must absorb.
  const raceCooldowns = new CooldownStore({ now: () => 0 });
  const raceGateway = createGateway({
    registry,
    cooldowns: raceCooldowns,
    logger: silentLogger,
    send: async () => {},
  });

  const buy = () => raceGateway.handleEvent({
    body: '!buy iron_ore_x10 2',
    sender: 'race',
    chat: 'c1',
    id: 'race-dup-buy',
    fromMe: false,
  });
  const fight = () => raceGateway.handleEvent({
    body: '!fight goblin',
    sender: 'race',
    chat: 'c1',
    id: 'race-dup-fight',
    fromMe: false,
  });

  const results = await Promise.all([buy(), buy(), fight(), fight()]);
  assert.equal(results.filter((r) => r.error).length, 0, 'no duplicate should surface an error');

  const buyOutcomes = results.filter((r) => r.command === 'buy');
  assert.equal(buyOutcomes.filter((r) => r.result.idempotent === false).length, 1);
  assert.equal(buyOutcomes.filter((r) => r.result.idempotent === true).length, 1);
  assert.equal(await Purchase.countDocuments({ buyerId: 'race' }), 1);
  assert.equal(await itemQty('race', 'iron_ore'), 20);

  const fightOutcomes = results.filter((r) => r.command === 'fight');
  assert.equal(fightOutcomes.filter((r) => r.result.idempotent === false).length, 1);
  assert.equal(fightOutcomes.filter((r) => r.result.idempotent === true).length, 1);
  assert.equal(await Activity.countDocuments({ userId: 'race', activity: 'fight' }), 1);
  assert.equal(await InventoryItem.findOne({ userId: 'race', itemId: 'iron_sword' }).then((d) => d.durability), 99);
});