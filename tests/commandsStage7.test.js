'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const InventoryItem = require('../models/InventoryItem');
const Pet = require('../models/Pet');
const Activity = require('../models/Activity');
const QuestClaim = require('../models/QuestClaim');
const SocialLink = require('../models/SocialLink');
const Business = require('../models/Business');
const Property = require('../models/Property');
const IncomeClaim = require('../models/IncomeClaim');

const economy = require('../services/economyService');
const playerService = require('../services/playerService');
const inventoryService = require('../services/inventoryService');
const business = require('../services/businessService');
const property = require('../services/propertyService');

const { buildCommandRegistry } = require('../commands');
const { CooldownStore } = require('../core/cooldowns');
const { createRouter } = require('../core/router');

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
    InventoryItem.init(),
    Pet.init(),
    Activity.init(),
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
    InventoryItem.deleteMany({}),
    Pet.deleteMany({}),
    Activity.deleteMany({}),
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
    await economy.credit(userId, minor, { idempotencyKey: `seed-${userId}-${seq}-${Date.now()}` });
  }
}

async function addItem(userId, itemId, qty) {
  return inventoryService.addItem(userId, itemId, qty);
}

function freshRouter() {
  const cooldowns = new CooldownStore({ now: () => clock });
  return createRouter({
    registry: buildCommandRegistry(),
    cooldowns,
    logger: silentLogger,
    ownerIds: ['owner'],
    adminIds: ['admin'],
    moderatorIds: ['mod'],
  });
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

let router;

beforeEach(async () => {
  router = freshRouter();
});

test('business and property commands buy, upgrade, and collect through the router', async () => {
  await seed('biz');
  const start = await economy.getWallet('biz');

  let res = await send('!business', { sender: 'biz' });
  assert.equal(res.result.handled, true);
  assert.match(res.output, /Business Empire catalog/);
  assert.match(res.output, /Mining Franchise/);

  res = await send('!buybusiness mine', { sender: 'biz' });
  assert.equal(res.result.handled, true);
  assert.match(res.output, /Business purchased/);
  assert.match(res.output, /Mining Franchise/);
  assert.equal(await Business.countDocuments({ userId: 'biz', assetId: 'mine' }), 1);
  assert.equal(await economy.getWallet('biz'), start - 5_000_000);

  // Same message redelivered returns the original receipt without a second charge.
  const duplicate = await send('!buybusiness mine', { sender: 'biz', messageId: 'm1' });
  assert.equal(duplicate.result.handled, true);
  assert.match(duplicate.output, /Repeat purchase detected/);
  assert.equal(await economy.getWallet('biz'), start - 5_000_000);

  res = await send('!upgradebusiness mine', { sender: 'biz' });
  assert.match(res.output, /Business upgraded/);
  assert.equal((await Business.findOne({ userId: 'biz', assetId: 'mine' }).lean()).level, 2);

  res = await send('!collectbusiness mine', { sender: 'biz' });
  await Business.updateOne({ userId: 'biz', assetId: 'mine' }, { $set: { lastCollectedAt: new Date(Date.now() + 3600000) } });
  res = await send('!collectbusiness mine', { sender: 'biz' });
  assert.match(res.output, /Nothing to collect/);

  res = await send('!property', { sender: 'biz' });
  assert.match(res.output, /Properties & Real Estate catalog/);

  await send('!buyproperty apartment', { sender: 'biz' });
  assert.equal(await Property.countDocuments({ userId: 'biz', assetId: 'apartment' }), 1);
  res = await send('!upproperty apartment', { sender: 'biz' });
  assert.match(res.output, /Property upgraded/);
  assert.equal((await Property.findOne({ userId: 'biz', assetId: 'apartment' }).lean()).level, 2);
  res = await send('!collectproperty apartment', { sender: 'biz' });
  await Property.updateOne({ userId: 'biz', assetId: 'apartment' }, { $set: { lastCollectedAt: new Date(Date.now() + 3600000) } });
  res = await send('!collectproperty apartment', { sender: 'biz' });
  assert.match(res.output, /Nothing to collect/);
});

test('pet commands adopt, feed, and list through the router', async () => {
  await seed('petuser');
  const start = await economy.getWallet('petuser');

  let res = await send('!pets', { sender: 'petuser' });
  assert.match(res.output, /Pets & Companions catalog/);
  assert.match(res.output, /You own no pets yet/);

  res = await send('!adoptpet puppy', { sender: 'petuser' });
  assert.match(res.output, /Pet adopted/);
  assert.match(res.output, /Puppy/);
  assert.equal(await Pet.countDocuments({ userId: 'petuser', petId: 'puppy' }), 1);
  assert.equal(await economy.getWallet('petuser'), start - 5_000_000);

  res = await send('!adoptpet puppy', { sender: 'petuser', messageId: 'dup-pet' });
  assert.match(res.output, /Repeat adoption detected/);
  assert.equal(await economy.getWallet('petuser'), start - 5_000_000);

  res = await send('!feedpet puppy', { sender: 'petuser', messageId: 'feed-1' });
  assert.match(res.output, /Pet fed/);
  assert.match(res.output, /XP/);

  res = await send('!feedpet puppy', { sender: 'petuser', messageId: 'feed-1' });
  assert.match(res.output, /Repeat feed detected/);
});

test('nature gather enforces the per-resource cooldown through the router', async () => {
  await seed('forager');
  let res = await send('!nature', { sender: 'forager' });
  assert.match(res.output, /Nature & Resources/);
  assert.match(res.output, /rare_ore/);

  res = await send('!gather wood_log', { sender: 'forager' });
  assert.match(res.output, /Gather complete/);
  const afterFirst = await InventoryItem.findOne({ userId: 'forager', itemId: 'wood_log' }).lean();
  assert.ok(afterFirst.qty >= 1);

  res = await send('!gather wood_log', { sender: 'forager' });
  assert.match(res.output, /gathered .* recently/i);
  const afterSecond = await InventoryItem.findOne({ userId: 'forager', itemId: 'wood_log' }).lean();
  assert.equal(afterSecond.qty, afterFirst.qty);
});

test('GTA commands show the garage and drive/race through the router', async () => {
  await seed('driver');
  await addItem('driver', 'badged_car', 1);
  await addItem('driver', 'hyperbike', 1);
  const start = await economy.getWallet('driver');

  let res = await send('!gta', { sender: 'driver' });
  assert.match(res.output, /Badged Car/);
  assert.match(res.output, /Hyperbike/);

  res = await send('!drive badged_car 10', { sender: 'driver' });
  assert.match(res.output, /Drive complete/);
  assert.match(res.output, /Earned/);
  const car = await InventoryItem.findOne({ userId: 'driver', itemId: 'badged_car' }).lean();
  assert.equal(car.fuel, 95);
  const afterDrive = await economy.getWallet('driver');
  assert.equal(afterDrive, start + 10 * 20_000);

  res = await send('!race hyperbike', { sender: 'driver' });
  assert.match(res.output, /Race complete/);
  const bike = await InventoryItem.findOne({ userId: 'driver', itemId: 'hyperbike' }).lean();
  assert.equal(bike.fuel, 99);
  const raceDoc = await Activity.findOne({ userId: 'driver', activity: 'race.hyperbike' }).sort({ createdAt: -1 }).lean();
  assert.equal(await economy.getWallet('driver'), afterDrive + raceDoc.result.prizeMinor);
});

test('combat commands show equipment and fight once per message', async () => {
  await seed('warrior');
  await addItem('warrior', 'iron_sword', 1);
  await addItem('warrior', 'steel_armor', 1);

  let res = await send('!combat', { sender: 'warrior' });
  assert.match(res.output, /Iron Sword/);
  assert.match(res.output, /Steel Armor/);

  res = await send('!fight goblin', { sender: 'warrior', messageId: 'fight-1' });
  assert.match(res.output, /Fight complete/);
  assert.match(res.output, /Sword durability: 99/);
  const sword = await InventoryItem.findOne({ userId: 'warrior', itemId: 'iron_sword' }).lean();
  assert.equal(sword.durability, 99);

  // Same message redelivered returns the original receipt.
  res = await send('!fight goblin', { sender: 'warrior', messageId: 'fight-1' });
  assert.match(res.output, /Repeat fight detected/);
  assert.equal((await InventoryItem.findOne({ userId: 'warrior', itemId: 'iron_sword' }).lean()).durability, 99);
});

test('quest commands list and claim once through the router', async () => {
  await seed('quester');
  await addItem('quester', 'wood_log', 5);
  const start = await economy.getWallet('quester');

  let res = await send('!quests', { sender: 'quester' });
  assert.match(res.output, /Wood Delivery/);
  assert.match(res.output, /wood_delivery/);

  res = await send('!claimquest wood_delivery', { sender: 'quester' });
  assert.match(res.output, /Claimed wood_delivery/);
  assert.equal(await QuestClaim.countDocuments({ userId: 'quester', questId: 'wood_delivery' }), 1);
  assert.equal(await economy.getWallet('quester'), start + 1_000_000);

  res = await send('!claimquest wood_delivery', { sender: 'quester' });
  assert.match(res.output, /already claimed/);
  assert.equal(await economy.getWallet('quester'), start + 1_000_000);

  res = await send('!claimquest does-not-exist', { sender: 'quester' });
  assert.match(res.output, /Unknown quest/);
});

test('casino commands list games and spin atomically through the router', async () => {
  await seed('gambler', 10_000_000);
  let res = await send('!casino', { sender: 'gambler' });
  assert.match(res.output, /Lucky Seven/);
  assert.match(res.output, /Coin Flip/);

  const start = await economy.getWallet('gambler');
  res = await send('!playcasino lucky_seven 100', { sender: 'gambler', messageId: 'spin-1' });
  assert.match(res.output, /Spin complete/);
  assert.match(res.output, /Wallet now/);
  const delta = (await economy.getWallet('gambler')) - start;
  assert.ok(delta === -10_000 || delta === 340_000);

  res = await send('!playcasino lucky_seven 100', { sender: 'gambler', messageId: 'spin-1' });
  assert.match(res.output, /Repeat spin detected/);
  assert.equal(await Activity.countDocuments({ userId: 'gambler', activity: 'casino.lucky_seven' }), 1);
});

test('social commands list friends, add friendships, and gift items', async () => {
  await seed('alice');
  await seed('bob');
  await addItem('alice', 'iron_sword', 1);

  let res = await send('!social', { sender: 'alice' });
  assert.match(res.output, /0 friend/);

  res = await send('!friend bob', { sender: 'alice' });
  assert.match(res.output, /Friendship established/);
  assert.equal(await SocialLink.countDocuments(), 1);

  res = await send('!friend bob', { sender: 'alice' });
  assert.match(res.output, /already friends/);
  assert.equal(await SocialLink.countDocuments(), 1);

  res = await send('!gift bob iron_sword 1', { sender: 'alice' });
  assert.match(res.output, /Gifted 1 iron_sword/);
  assert.equal((await InventoryItem.findOne({ userId: 'alice', itemId: 'iron_sword' }).lean()), null);
  assert.equal((await InventoryItem.findOne({ userId: 'bob', itemId: 'iron_sword' }).lean()).qty, 1);

  res = await send('!social', { sender: 'alice' });
  assert.match(res.output, /1 friend/);
});

test('media commands show credits, generate a card, and run utilities', async () => {
  await seed('creator');
  await addItem('creator', 'media_credit', 1);

  let res = await send('!media', { sender: 'creator' });
  assert.match(res.output, /media_credit x1/);

  res = await send('!generatemedia a red fox', { sender: 'creator' });
  assert.match(res.output, /Local card/);
  assert.match(res.output, /Media credits left: 0/);

  res = await send('!generatemedia another', { sender: 'creator' });
  assert.match(res.output, /You do not have Media Credit/i);

  res = await send('!utility base64 hi', { sender: 'creator' });
  assert.match(res.output, /aGk=/);

  res = await send('!utility sha256 hello', { sender: 'creator' });
  assert.match(res.output, /sha256: [0-9a-f]{64}$/);
});