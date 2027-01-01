'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const InventoryItem = require('../models/InventoryItem');
const Pet = require('../models/Pet');
const Activity = require('../models/Activity');
const NatureState = require('../models/NatureState');
const QuestClaim = require('../models/QuestClaim');
const SocialLink = require('../models/SocialLink');

const economy = require('../services/economyService');
const playerService = require('../services/playerService');
const inventoryService = require('../services/inventoryService');
const petService = require('../services/petService');
const natureService = require('../services/natureService');
const gtaService = require('../services/gtaService');
const combatService = require('../services/combatService');
const questService = require('../services/questService');
const casinoService = require('../services/casinoService');
const socialService = require('../services/socialService');
const mediaService = require('../services/mediaService');

const HOUR = 3600000;
const START = new Date('2027-07-01T00:00:00.000Z');

let replset;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([
    User.init(),
    Transaction.init(),
    InventoryItem.init(),
    Pet.init(),
    Activity.init(),
    NatureState.init(),
    QuestClaim.init(),
    SocialLink.init(),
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
    NatureState.deleteMany({}),
    QuestClaim.deleteMany({}),
    SocialLink.deleteMany({}),
  ]);
});

async function seed(userId, minor = 10_000_000_000_000) {
  await playerService.ensurePlayer(userId, userId);
  if (minor > 0) {
    await economy.credit(userId, minor, { idempotencyKey: `seed-${userId}-${randomUUID()}` });
  }
}

async function addItem(userId, itemId, qty) {
  return inventoryService.addItem(userId, itemId, qty);
}

async function wallet(userId) {
  return economy.getWallet(userId);
}

test('pet adoption, feeding, idempotency, and the level-25 ceiling work atomically', async () => {
  await seed('owner');
  const start = await wallet('owner');
  const adopted = await petService.adoptPet('owner', 'puppy', 'adopt-1');
  assert.equal(adopted.ok, true);
  assert.equal(adopted.idempotent, false);
  assert.equal(adopted.level, 1);
  assert.equal(adopted.costMinor, 5_000_000);
  assert.equal(await wallet('owner'), start - 5_000_000);
  assert.equal(await Pet.countDocuments({ userId: 'owner', petId: 'puppy' }), 1);

  const duplicate = await petService.adoptPet('owner', 'puppy', 'adopt-1');
  assert.equal(duplicate.idempotent, true);
  assert.equal(await wallet('owner'), start - 5_000_000);
  assert.equal(await Pet.countDocuments({ userId: 'owner', petId: 'puppy' }), 1);

  // Feeding accumulates XP and eventually levels the pet up.
  let last = duplicate;
  for (let i = 0; i < 40; i += 1) {
    last = await petService.feedPet('owner', 'puppy', `feed-${i}`);
    assert.equal(last.ok, true);
  }
  assert.ok(last.level > 1);
  assert.equal(last.xpToNext, 2000 * last.level);
  const doc = await Pet.findOne({ userId: 'owner', petId: 'puppy' }).lean();
  assert.equal(doc.level, last.level);
  assert.equal(doc.xp, last.xp);

  const feedAgain = await petService.feedPet('owner', 'puppy', 'feed-0');
  assert.equal(feedAgain.idempotent, true);
  assert.equal((await Pet.findOne({ userId: 'owner', petId: 'puppy' }).lean()).level, last.level);

  // Max level is a hard ceiling with no charge or write.
  await Pet.updateOne({ userId: 'owner', petId: 'puppy' }, { $set: { level: 25, xp: 0 } });
  const before = await wallet('owner');
  await assert.rejects(
    petService.feedPet('owner', 'puppy', 'feed-max'),
    (err) => err.code === 'MAX_LEVEL',
  );
  assert.equal(await wallet('owner'), before);

  // Unknown pet and unowned pet are clean errors.
  await assert.rejects(
    petService.adoptPet('owner', 'unicorn', 'adopt-dragon'),
    (err) => err.code === 'INVALID_PET',
  );
  await assert.rejects(
    petService.feedPet('owner', 'phoenix', 'feed-unowned'),
    (err) => err.code === 'NOT_OWNED',
  );
});

test('pet adoption rejects insufficient funds without writes', async () => {
  await seed('broke', 100_000);
  await assert.rejects(
    petService.adoptPet('broke', 'phoenix', 'broke-adopt'),
    (err) => err.code === 'INSUFFICIENT_FUNDS',
  );
  assert.equal(await Pet.countDocuments({ userId: 'broke' }), 0);
  assert.equal(await Transaction.countDocuments({ userId: 'broke', action: 'pet.adopt' }), 0);
  assert.equal(await wallet('broke'), 100_000);
});

test('nature gathering applies one roll per key, enforces cooldowns, and is idempotent', async () => {
  await seed('forager');
  const now = new Date(START.getTime());
  const first = await natureService.gatherResource('forager', 'wood_log', 'gather-1', now);
  assert.equal(first.ok, true);
  assert.equal(first.idempotent, false);
  assert.ok(first.qty >= 1 && first.qty <= 3);
  assert.equal(first.itemId, 'wood_log');

  const duplicate = await natureService.gatherResource('forager', 'wood_log', 'gather-1', now);
  assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.qty, first.qty);
  assert.equal(await Activity.countDocuments({ userId: 'forager', activity: 'gather.wood_log' }), 1);

  // Within the per-resource cooldown, a new key is rejected with no writes.
  const inventoryAfterFirst = await InventoryItem.findOne({ userId: 'forager', itemId: 'wood_log' }).lean();
  await assert.rejects(
    natureService.gatherResource('forager', 'wood_log', 'gather-2', new Date(now.getTime() + 30 * 60000)),
    (err) => err.code === 'COOLDOWN' && err.retryAfterMs > 0,
  );
  assert.equal(await InventoryItem.countDocuments({ userId: 'forager', itemId: 'wood_log' }), 1);
  assert.equal((await InventoryItem.findOne({ userId: 'forager', itemId: 'wood_log' }).lean()).qty, inventoryAfterFirst.qty);

  // After the cooldown, a new key rolls and applies exactly one new reward.
  const afterCooldown = await natureService.gatherResource(
    'forager',
    'wood_log',
    'gather-2',
    new Date(now.getTime() + HOUR),
  );
  assert.equal(afterCooldown.idempotent, false);
  const afterSecond = await InventoryItem.findOne({ userId: 'forager', itemId: 'wood_log' }).lean();
  assert.equal(afterSecond.qty, inventoryAfterFirst.qty + afterCooldown.qty);
  assert.equal(await Activity.countDocuments({ userId: 'forager', activity: 'gather.wood_log' }), 2);

  // Different resources have independent cooldowns.
  const rare = await natureService.gatherResource('forager', 'rare_ore', 'gather-rare', now);
  assert.equal(rare.itemId, 'rare_ore');
  assert.ok(rare.qty >= 1 && rare.qty <= 2);
});

test('GTA driving consumes fuel, pays cash, and rejects runs without fuel', async () => {
  await seed('driver');
  await addItem('driver', 'badged_car', 1);
  const startWallet = await wallet('driver');

  const first = await gtaService.driveVehicle('driver', 'badged_car', 100, 'drive-1', START);
  assert.equal(first.idempotent, false);
  assert.equal(first.miles, 100);
  assert.equal(first.fuelNeeded, 50);
  assert.equal(first.earnedMinor, 100 * 20_000);
  assert.equal(first.fuelAfter, 50);
  assert.equal(await wallet('driver'), startWallet + first.earnedMinor);

  const duplicate = await gtaService.driveVehicle('driver', 'badged_car', 100, 'drive-1', START);
  assert.equal(duplicate.idempotent, true);
  assert.equal(await wallet('driver'), startWallet + first.earnedMinor);

  const second = await gtaService.driveVehicle('driver', 'badged_car', 100, 'drive-2', START);
  assert.equal(second.fuelAfter, 0);
  assert.equal(await wallet('driver'), startWallet + first.earnedMinor + second.earnedMinor);

  await assert.rejects(
    gtaService.driveVehicle('driver', 'badged_car', 100, 'drive-3', START),
    (err) => err.code === 'INSUFFICIENT_FUEL',
  );
  assert.equal(await wallet('driver'), startWallet + first.earnedMinor + second.earnedMinor);
  assert.equal(await Activity.countDocuments({ userId: 'driver', activity: 'drive.badged_car' }), 2);
});

test('GTA racing spends fuel and pays exactly the rolled prize once per key', async () => {
  await seed('racer');
  await addItem('racer', 'hyperbike', 1);
  const startWallet = await wallet('racer');

  const race = await gtaService.race('racer', 'hyperbike', 'race-1');
  assert.equal(race.idempotent, false);
  assert.ok(race.prizeMinor > 0);
  assert.equal(race.fuelAfter, 99);
  assert.equal(await wallet('racer'), startWallet + race.prizeMinor);

  const duplicate = await gtaService.race('racer', 'hyperbike', 'race-1');
  assert.equal(duplicate.idempotent, true);
  assert.equal(await wallet('racer'), startWallet + race.prizeMinor);
  assert.equal(await Activity.countDocuments({ userId: 'racer', activity: 'race.hyperbike' }), 1);
});

test('combat consumes sword durability, pays the rolled prize, and rejects broken weapons', async () => {
  await seed('warrior');
  await addItem('warrior', 'iron_sword', 1);
  await addItem('warrior', 'steel_armor', 1);
  const startWallet = await wallet('warrior');

  const fight = await combatService.fight('warrior', 'goblin', 'fight-1');
  assert.equal(fight.idempotent, false);
  assert.ok(fight.damage >= 1);
  assert.equal(fight.prizeMinor, fight.damage * 100_000);
  assert.equal(fight.durabilityAfter, 99);
  assert.equal(await wallet('warrior'), startWallet + fight.prizeMinor);

  const duplicate = await combatService.fight('warrior', 'goblin', 'fight-1');
  assert.equal(duplicate.idempotent, true);
  assert.equal(await wallet('warrior'), startWallet + fight.prizeMinor);
  assert.equal((await InventoryItem.findOne({ userId: 'warrior', itemId: 'iron_sword' }).lean()).durability, 99);

  // A broken sword cannot be used and must not charge the wallet.
  await InventoryItem.updateOne(
    { userId: 'warrior', itemId: 'iron_sword' },
    { $set: { durability: 0, broken: true } },
  );
  const before = await wallet('warrior');
  await assert.rejects(
    combatService.fight('warrior', 'goblin', 'fight-2'),
    (err) => err.code === 'BROKEN_WEAPON',
  );
  assert.equal(await wallet('warrior'), before);
});

test('quest claims consume requirements, pay once, and block replay with a new key', async () => {
  await seed('quester');
  await addItem('quester', 'wood_log', 5);
  const startWallet = await wallet('quester');

  const claim = await questService.claimQuest('quester', 'wood_delivery', 'quest-1');
  assert.equal(claim.ok, true);
  assert.equal(claim.idempotent, false);
  assert.equal(claim.questId, 'wood_delivery');
  assert.equal(claim.rewardMinor, 1_000_000);
  assert.equal(claim.balanceAfterMinor, startWallet + 1_000_000);
  assert.equal(claim.rewardsGranted[0].itemId, 'wood_log');
  assert.equal(claim.rewardsGranted[0].qty, 1);
  assert.equal(claim.consumed[0].qty, 5);
  assert.equal(await wallet('quester'), startWallet + 1_000_000);

  // New idempotency key but the same quest is still one-time.
  const replay = await questService.claimQuest('quester', 'wood_delivery', 'quest-2');
  assert.equal(replay.idempotent, true);
  assert.equal(replay.alreadyClaimed, true);
  assert.equal(await wallet('quester'), startWallet + 1_000_000);
  assert.equal(await QuestClaim.countDocuments({ userId: 'quester', questId: 'wood_delivery' }), 1);

  // Missing requirements leave the wallet and inventory untouched.
  await addItem('quester', 'iron_ore', 1);
  const beforeWallet = await wallet('quester');
  const beforeOre = (await InventoryItem.findOne({ userId: 'quester', itemId: 'iron_ore' }).lean()).qty;
  await assert.rejects(
    questService.claimQuest('quester', 'ore_delivery', 'quest-missing'),
    (err) => err.code === 'MISSING_REQUIREMENTS',
  );
  assert.equal(await wallet('quester'), beforeWallet);
  assert.equal((await InventoryItem.findOne({ userId: 'quester', itemId: 'iron_ore' }).lean()).qty, beforeOre);
});

test('casino bets are atomic, idempotent, and never pay twice', async () => {
  await seed('player', 100_000_000);
  const start = await wallet('player');
  const bet = 100_000;

  const spin = await casinoService.playCasino('player', 'lucky_seven', bet, 'spin-1');
  assert.equal(spin.idempotent, false);
  assert.equal(spin.betMinor, bet);
  assert.ok(spin.payoutMinor === 0 || spin.payoutMinor === bet * 35);
  assert.equal(spin.balanceAfterMinor, start - bet + spin.payoutMinor);
  assert.equal(await wallet('player'), start - bet + spin.payoutMinor);

  const duplicate = await casinoService.playCasino('player', 'lucky_seven', bet, 'spin-1');
  assert.equal(duplicate.idempotent, true);
  assert.equal(await wallet('player'), start - bet + spin.payoutMinor);

  // Concurrent duplicates settle once.
  const concurrent = await Promise.all([
    casinoService.playCasino('player', 'coin_flip', bet, 'spin-race'),
    casinoService.playCasino('player', 'coin_flip', bet, 'spin-race'),
  ]);
  assert.equal(concurrent.every((result) => result.ok), true);
  const applied = concurrent.find((result) => result.idempotent === false);
  assert.ok(applied);
  assert.equal(await wallet('player'), start - bet + spin.payoutMinor - bet + applied.payoutMinor);

  await assert.rejects(
    casinoService.playCasino('player', 'lucky_seven', 10_000_000_000, 'spin-broke'),
    (err) => err.code === 'INSUFFICIENT_FUNDS',
  );
  assert.equal(await Activity.countDocuments({ userId: 'player', activity: 'casino.lucky_seven' }), 1);
  assert.equal(await Activity.countDocuments({ userId: 'player', activity: 'casino.coin_flip' }), 1);
});

test('social friendships are undirected and gifts transfer exactly once', async () => {
  await seed('alice');
  await seed('bob');
  await addItem('alice', 'iron_sword', 1);

  const friend = await socialService.friend('alice', 'bob', 'friend-1');
  assert.equal(friend.alreadyFriends, false);
  assert.equal(await SocialLink.countDocuments(), 1);
  const reversed = await socialService.friend('bob', 'alice', 'friend-2');
  assert.equal(reversed.alreadyFriends, true);
  assert.equal(await SocialLink.countDocuments(), 1);

  const duplicate = await socialService.friend('alice', 'bob', 'friend-1');
  assert.equal(duplicate.idempotent, true);
  assert.equal(await SocialLink.countDocuments(), 1);

  const gift = await socialService.gift('alice', 'bob', 'iron_sword', 1, 'gift-1');
  assert.equal(gift.idempotent, false);
  assert.equal(gift.qty, 1);
  assert.equal((await InventoryItem.findOne({ userId: 'alice', itemId: 'iron_sword' }).lean()), null);
  assert.equal((await InventoryItem.findOne({ userId: 'bob', itemId: 'iron_sword' }).lean()).qty, 1);

  const duplicateGift = await socialService.gift('alice', 'bob', 'iron_sword', 1, 'gift-1');
  assert.equal(duplicateGift.idempotent, true);
  assert.equal((await InventoryItem.findOne({ userId: 'bob', itemId: 'iron_sword' }).lean()).qty, 1);

  await assert.rejects(socialService.friend('alice', 'alice', 'friend-self'), (err) => err.code === 'SELF_FRIEND');
  await assert.rejects(
    socialService.gift('alice', 'nobody', 'iron_sword', 1, 'gift-unknown'),
    (err) => err.code === 'USER_NOT_FOUND',
  );
});

test('media generation spends one credit per accepted prompt and is idempotent', async () => {
  await seed('creativity');
  await addItem('creativity', 'media_credit', 2);

  const first = await mediaService.generateMedia('creativity', 'a red fox in snow', 'media-1');
  assert.equal(first.idempotent, false);
  assert.equal(first.creditsAfter, 1);
  assert.ok(first.ref.length > 0);
  assert.ok(first.body.some((line) => line.includes('a red fox in snow')));

  const duplicate = await mediaService.generateMedia('creativity', 'a red fox in snow', 'media-1');
  assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.creditsAfter, 1);
  assert.equal(duplicate.ref, first.ref);

  const second = await mediaService.generateMedia('creativity', 'another prompt', 'media-2');
  assert.equal(second.creditsAfter, 0);

  await assert.rejects(
    mediaService.generateMedia('creativity', 'no credits left', 'media-3'),
    (err) => err.code === 'ITEM_NOT_FOUND' || err.code === 'INSUFFICIENT_ITEMS',
  );
  assert.equal(await Activity.countDocuments({ userId: 'creativity', activity: 'media.generate' }), 2);

  assert.equal(mediaService.utility('base64', 'hi'), 'aGk=');
  assert.equal(mediaService.utility('base64decode', 'aGk='), 'hi');
  assert.equal(mediaService.utility('hex', 'hi'), '6869');
  assert.equal(mediaService.utility('hexdecode', '6869'), 'hi');
  assert.match(mediaService.utility('sha256', 'hi'), /^[0-9a-f]{64}$/);
  assert.equal(mediaService.utility('length', 'hello'), '5');
});

test('gameplay engine guarantees one result per key and safe result objects', async () => {
  const { runActivity, rollWeighted, rollD100 } = require('../core/gameplayEngine');
  await seed('engine');

  let rolls = 0;
  const roll = () => {
    rolls += 1;
    return { value: rolls };
  };
  const first = await runActivity({
    userId: 'engine',
    activity: 'test',
    idempotencyKey: 'engine-key',
    roll,
    apply: async () => ({ applied: true }),
  });
  assert.equal(first.idempotent, false);
  assert.equal(first.value, 1);
  assert.equal(rolls, 1);

  const duplicate = await runActivity({
    userId: 'engine',
    activity: 'test',
    idempotencyKey: 'engine-key',
    roll,
    apply: async () => ({ applied: true }),
  });
  assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.value, 1);
  assert.equal(rolls, 1);

  assert.equal(rollD100(() => 0), 1);
  assert.equal(rollD100(() => 0.9999), 100);
  assert.equal(rollWeighted(() => 0, [{ weight: 1, value: 'a' }, { weight: 1, value: 'b' }]), 'a');
  assert.equal(rollWeighted(() => 0.9999, [{ weight: 1, value: 'a' }, { weight: 1, value: 'b' }]), 'b');
});

test('concurrent quest claims for one quest pay exactly once', async () => {
  await seed('race-quest');
  await addItem('race-quest', 'wood_log', 5);
  const start = await wallet('race-quest');

  const results = await Promise.all([
    questService.claimQuest('race-quest', 'wood_delivery', 'race-quest-1'),
    questService.claimQuest('race-quest', 'wood_delivery', 'race-quest-2'),
  ]);

  assert.equal(results.every((result) => result.ok), true);
  assert.equal(results.filter((result) => result.idempotent === false).length, 1);
  assert.equal(results.filter((result) => result.alreadyClaimed === true).length, 1);
  assert.equal(await wallet('race-quest'), start + 1_000_000);
  assert.equal(await QuestClaim.countDocuments({ userId: 'race-quest', questId: 'wood_delivery' }), 1);
});

test('concurrent pet adoptions for one pet charge exactly once', async () => {
  await seed('race-pet');
  const start = await wallet('race-pet');

  const results = await Promise.all([
    petService.adoptPet('race-pet', 'kitten', 'race-pet-1'),
    petService.adoptPet('race-pet', 'kitten', 'race-pet-2'),
  ]);

  assert.equal(results.every((result) => result.ok), true);
  assert.equal(results.filter((result) => result.idempotent === false).length, 1);
  assert.equal(await wallet('race-pet'), start - 8_000_000);
  assert.equal(await Pet.countDocuments({ userId: 'race-pet', petId: 'kitten' }), 1);
});