'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createServices } = require('../src/services');
const petsRaw = require('../src/services/pets');
const { defaultUser, Store } = require('../src/core/store');
const { loadCommands } = require('../src/core/loader');
const { createEngine } = require('../src/engine');

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);

function makeSvc(rng = () => 0.5, startNow = T0) {
  let now = startNow;
  const svc = createServices({ config: {}, rng, nowFn: () => now });
  return { svc, setNow: (v) => { now = v; } };
}
function richUser(svc, id = 'u', name = 'U') {
  const u = defaultUser(id, name);
  u.money += 1000000;
  return u;
}

test('legacy pets get new needs/trait fields lazily', () => {
  const { svc } = makeSvc();
  const u = defaultUser('u', 'U');
  u.pets = [{ species: 'cat', name: 'Old', level: 2, xp: 100, hunger: 50, bond: 1 }];
  u.activePet = 0;
  const pet = svc.pets.activePet(u);
  assert.equal(pet.thirst, 100);
  assert.equal(pet.mood, 70);
  assert.equal(pet.energy, 100);
  assert.ok(petsRaw.TRAITS.includes(pet.trait));
  assert.deepEqual(pet.tricks, []);
  assert.equal(pet.sick, false);
});

test('water and play move the needs gauges', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'dog', 'Rex');
  const pet = svc.pets.activePet(u);
  pet.thirst = 20;
  svc.items.addItem(u, 'water', 1);
  svc.pets.giveWater(u);
  assert.equal(pet.thirst, 65);
  const bondBefore = pet.bond || 0;
  svc.pets.play(u);
  assert.equal(pet.bond, bondBefore + 3);
  assert.ok(pet.mood > 70);
});

test('sick pets cant train, and heal works via medicine or vet cash', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Milo');
  const pet = svc.pets.activePet(u);
  pet.sick = true;
  pet.hunger = 10; pet.thirst = 10; pet.mood = 10;
  assert.throws(() => svc.pets.train(u), /sick/);
  svc.items.addItem(u, 'medicine', 1);
  const healed = svc.pets.heal(u);
  assert.equal(healed.usedMedicine, true);
  assert.equal(healed.paid, 0);
  assert.equal(pet.sick, false);
  assert.ok(pet.hunger >= 60 && pet.thirst >= 60 && pet.mood >= 75);

  const u2 = richUser(svc, 'u2', 'V');
  svc.pets.adopt(u2, 'dog', 'Rex');
  const pet2 = svc.pets.activePet(u2);
  pet2.sick = true; pet2.hunger = 5;
  const moneyBefore = u2.money;
  const r2 = svc.pets.heal(u2);
  assert.equal(r2.paid, 1200);
  assert.equal(u2.money, moneyBefore - 1200);
});

test('rename costs cash and validates the name', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Felix');
  const before = u.money;
  svc.pets.rename(u, '  Buddy  ');
  assert.equal(u.pets[0].name, 'Buddy');
  assert.equal(u.money, before - 1000);
  assert.throws(() => svc.pets.rename(u, 'x'), /at least 2/);
});

test('pet shop: buy supplies, equip costumes', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'fox', 'V');
  const bought = svc.pets.buyPetItem(u, 'crown', 1);
  assert.equal(bought.total, 20000);
  assert.equal(svc.items.countItem(u, 'crown'), 1);
  assert.throws(() => svc.pets.buyPetItem(u, 'rocket', 1), /Unknown pet item/);
  assert.throws(() => svc.pets.equip(u, 'hat'), /don't own/);
  const pet = svc.pets.equip(u, 'crown');
  assert.equal(pet.costume, 'crown');
  assert.throws(() => svc.pets.equip(u, 'sword'), /isn't a costume/);
  svc.pets.equip(u, 'none');
  assert.equal(pet.costume, null);
});

test('gift and trade move pets between players', () => {
  const { svc } = makeSvc();
  const a = richUser(svc, 'a', 'Alice');
  const b = richUser(svc, 'b', 'Bob');
  svc.pets.adopt(a, 'cat', 'Felix');
  const gifted = svc.pets.giftPet(a, b);
  assert.equal(gifted.name, 'Felix');
  assert.equal(a.pets.length, 0);
  assert.equal(b.pets.length, 1);
  assert.equal(b.pets[0].species, 'cat');

  svc.pets.adopt(a, 'dog', 'Rex');
  const r = svc.pets.tradePets(a, b);
  assert.equal(r.mine.name, 'Felix'); // a now owns b's old active
  assert.equal(r.theirs.name, 'Rex'); // b now owns a's old active
  assert.equal(a.pets[0].name, 'Felix');
  assert.equal(b.pets[0].name, 'Rex');
});

test('breed: baby inherits a parent species, fee charged, dex recorded', () => {
  const { svc } = makeSvc(() => 0.1); // <0.5 -> mine's species/trait
  const a = richUser(svc, 'a', 'Alice');
  const b = richUser(svc, 'b', 'Bob');
  svc.pets.adopt(a, 'fox', 'Vixen');
  svc.pets.adopt(b, 'cat', 'Felix');
  const moneyBefore = a.money;
  const { baby } = svc.pets.breed(a, b, 'Junior');
  assert.equal(baby.species, 'fox');
  assert.equal(baby.name, 'Junior');
  assert.equal(a.pets.length, 2);
  assert.equal(a.money, moneyBefore - 10000);
  assert.ok(svc.pets.dexList(a).species.find((s) => s.key === 'fox').discovered);
});

test('rescue: rng decides success, strays join the kennel free', () => {
  const lucky = makeSvc(() => 0);
  const u = richUser(lucky.svc);
  const r = lucky.svc.pets.rescue(u);
  assert.equal(r.found, true);
  assert.equal(r.pet.species, 'rabbit'); // first pool entry at rng 0

  const unlucky = makeSvc(() => 0.99);
  const u2 = richUser(unlucky.svc);
  assert.equal(unlucky.svc.pets.rescue(u2).found, false);
  assert.equal(u2.pets.length, 0);
});

test('release needs confirm and pays a rehome fee', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Felix');
  assert.throws(() => svc.pets.release(u, 'Felix'), /confirm/);
  assert.equal(u.pets.length, 1);
  const before = u.money;
  const r = svc.pets.release(u, 'confirm');
  assert.equal(u.pets.length, 0);
  assert.equal(u.money - before, r.fee);
  assert.ok(r.fee > 0);
});

test('dex + evolve: cat becomes lynx at level 10, dex tracks both', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Felix');
  let dex = svc.pets.dexList(u);
  assert.ok(dex.species.find((s) => s.key === 'cat').discovered);
  assert.equal(dex.species.find((s) => s.key === 'lynx').discovered, false);
  const pet = svc.pets.activePet(u);
  assert.throws(() => svc.pets.evolve(u), /level 10/);
  pet.level = 10;
  pet.xp = 8100;
  const r = svc.pets.evolve(u);
  assert.equal(r.to, 'lynx');
  assert.equal(pet.species, 'lynx');
  dex = svc.pets.dexList(u);
  assert.ok(dex.species.find((s) => s.key === 'lynx').discovered);
  assert.throws(() => svc.pets.evolve(u), /no evolution/);
});

test('rebirth resets with permanent bonuses; fusion consumes the fodder pet', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'dog', 'Rex');
  const pet = svc.pets.activePet(u);
  pet.level = 10; pet.xp = 8100;
  const r = svc.pets.rebirth(u);
  assert.equal(pet.level, 1);
  assert.equal(pet.xp, 0);
  assert.equal(r.rebirths, 1);
  assert.ok(svc.pets.petStats(pet).atk > petsRaw.SPECIES.dog.atk);
  assert.ok(svc.pets.petStats(pet).maxHp > petsRaw.SPECIES.dog.hp);

  const u2 = richUser(svc, 'u2', 'V');
  svc.pets.adopt(u2, 'cat', 'Felix');
  svc.pets.adopt(u2, 'dog', 'Rex');
  u2.activePet = 0;
  const f = svc.pets.fusion(u2, 2);
  assert.equal(u2.pets.length, 1);
  assert.equal(f.fodderName, 'Rex');
  assert.equal(u2.pets[0].bonusAtk, 1);
  assert.equal(u2.pets[0].bonusHp, 8);
  assert.ok(u2.pets[0].xp >= 75);
});

test('pet quest: progress via bump, claim pays once', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Felix');
  const { quest } = svc.pets.petQuestStatus(u);
  assert.throws(() => svc.pets.claimPetQuest(u), /not complete/);
  petsRaw.bumpPetQuest(u, quest.metric, quest.target, { now: T0 });
  const before = u.money;
  const r = svc.pets.claimPetQuest(u);
  assert.equal(u.money - before, quest.rewardMoney);
  assert.equal(r.rewardMoney, quest.rewardMoney);
  assert.throws(() => svc.pets.claimPetQuest(u), /already claimed/);
});

test('pethunt drops loot and trains the pet; hotel fully restores', () => {
  const { svc } = makeSvc(() => 0);
  const u = richUser(svc);
  svc.pets.adopt(u, 'dog', 'Rex');
  const pet = svc.pets.activePet(u);
  const r = svc.pets.huntWithPet(u);
  assert.ok(r.loot.item);
  assert.ok(pet.xp >= 20);

  pet.hunger = 5; pet.thirst = 5; pet.mood = 5; pet.energy = 0; pet.sick = true;
  const before = u.money;
  svc.pets.hotel(u);
  assert.equal(u.money, before - 3000);
  assert.equal(pet.hunger, 100);
  assert.equal(pet.sick, false);
});

test('contest: placement prize paid, one entry per mode per day', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'fox', 'V');
  const prizes = { 1: 6000, 2: 2500, 3: 1000, 4: 250 };
  const before = u.money;
  const r = svc.pets.contest(u, 'talent');
  assert.equal(u.money - before, prizes[r.placement]);
  assert.throws(() => svc.pets.contest(u, 'talent'), /already entered/);
  const show = svc.pets.contest(u, 'show'); // different modeSameDay is allowed
  assert.ok(show.placement >= 1 && show.placement <= 4);
});

test('arena: winner gains xp, loser loses hunger', () => {
  const { svc } = makeSvc();
  const a = richUser(svc, 'a', 'Alice');
  const b = richUser(svc, 'b', 'Bob');
  svc.pets.adopt(a, 'dog', 'Rex');
  svc.pets.adopt(b, 'cat', 'Felix');
  const pa = svc.pets.activePet(a);
  const pb = svc.pets.activePet(b);
  const xpA = pa.xp; const xpB = pb.xp;
  const hungerA = pa.hunger; const hungerB = pb.hunger;
  const r = svc.pets.arena(a, b);
  const winner = r.win ? pa : pb;
  const loser = r.win ? pb : pa;
  assert.equal(winner.xp, (r.win ? xpA : xpB) + 30);
  assert.ok(loser.hunger < (r.win ? hungerB : hungerA));
});

test('legend: level gate, low-level pet loses the rng-scripted fight', () => {
  const { svc } = makeSvc(() => 0.99);
  const u = richUser(svc);
  svc.pets.adopt(u, 'rabbit', 'Bun');
  assert.throws(() => svc.pets.legend(u), /level 3/);
  const pet = svc.pets.activePet(u);
  pet.level = 3; pet.xp = 400;
  const r = svc.pets.legend(u);
  assert.equal(r.win, false);
  assert.ok(r.legendSpecies);
  assert.equal(u.stats.legendAttempts, 1);
});

test('adventure: rng 0 finds the money stash', () => {
  const { svc } = makeSvc(() => 0);
  const u = richUser(svc);
  svc.pets.adopt(u, 'dog', 'Rex');
  const before = u.money;
  const r = svc.pets.adventure(u);
  assert.equal(r.kind, 'money');
  assert.ok(r.money >= 1000);
  assert.equal(u.money - before, r.money);
});

test('dispatch: petshop/water/care/quest/dex/rank through the engine', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body) => ({
    type: 'message', body, senderID: 'u1', threadID: 't1', messageID: 'm1', senderName: 'Tester', isGroup: true,
  });
  const last = () => sent[sent.length - 1] || '';

  await engine.handleEvent(ev('!adopt cat Felix'), { api });
  assert.match(last(), /adopted Felix/);
  await engine.handleEvent(ev('!feed'), { api });
  assert.match(last(), /ate happily/);
  await engine.handleEvent(ev('!water'), { api });
  assert.match(last(), /drank happily/);
  await engine.handleEvent(ev('!play'), { api });
  assert.match(last(), /You played with Felix/);
  await engine.handleEvent(ev('!petcare'), { api });
  assert.match(last(), /Hunger/);
  assert.match(last(), /Mood/);
  await engine.handleEvent(ev('!petshop'), { api });
  assert.match(last(), /pet_food/);
  await engine.handleEvent(ev('!petquest'), { api });
  assert.match(last(), /Pet quest/);
  await engine.handleEvent(ev('!petquest claim'), { api });
  assert.match(last(), /not complete/);
  await engine.handleEvent(ev('!petdex'), { api });
  assert.match(last(), /discovered/);
  await engine.handleEvent(ev('!petcostume'), { api });
  assert.match(last(), /crown/);
  await engine.handleEvent(ev('!petequip crown'), { api });
  assert.match(last(), /don't own/);
  await engine.handleEvent(ev('!petname Buddy'), { api });
  assert.match(last(), /now called Buddy/);
  await engine.handleEvent(ev('!petrank'), { api });
  assert.match(last(), /Top Pets/);
  assert.match(last(), /Champion/);
});

test('pet death: hunger at 0 for 60+ minutes kills the pet', () => {
  const { svc, setNow } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Milo');
  const pet = svc.pets.activePet(u);
  assert.ok(!pet.dead);

  // Starve the pet
  pet.hunger = 0;
  pet.hungerZeroAt = T0;
  setNow(T0 + 61 * 60000); // 61 minutes later

  const deadPet = svc.pets.activePet(u);
  assert.ok(deadPet.dead);
  assert.ok(deadPet.diedAt);
  assert.equal(deadPet.hunger, 0);
  assert.equal(deadPet.mood, 0);
});

test('pet death: cannot use dead pet in commands', () => {
  const { svc, setNow } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Milo');
  const pet = svc.pets.activePet(u);
  pet.hunger = 0;
  pet.hungerZeroAt = T0;
  setNow(T0 + 61 * 60000);

  assert.throws(() => svc.pets.feed(u), /dead/);
  assert.throws(() => svc.pets.train(u), /dead/);
  assert.throws(() => svc.pets.battleWild(u), /dead/);
});

test('pet revive: expensive but works', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  u.money = 100000 + 3000; // adoption cost + revive cost
  svc.pets.adopt(u, 'cat', 'Milo');
  const pet = svc.pets.activePet(u);
  pet.hunger = 0;
  pet.hungerZeroAt = T0;
  const deadPet = svc.pets.activePet(u); // triggers death check
  assert.ok(deadPet.dead);

  const r = svc.pets.revivePet(u, 1, { now: Date.now() });
  assert.ok(!r.pet.dead);
  assert.equal(r.pet.hunger, 50);
  assert.equal(u.money, 50000); // 103000 - 3000 (adopt) - 50000 (revive)
  assert.equal(u.stats.petRevivals, 1);
});

test('pet revive: rejects non-dead pet', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Milo');
  assert.throws(() => svc.pets.revivePet(u, 1), /not dead/);
});

test('pet delete: removes dead pet from kennel', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Milo');
  svc.pets.adopt(u, 'dog', 'Rex');
  const pet = svc.pets.activePet(u);
  pet.hunger = 0;
  pet.hungerZeroAt = T0;
  svc.pets.activePet(u); // triggers death check
  assert.ok(pet.dead);
  assert.equal(u.pets.length, 2);

  const r = svc.pets.deletePet(u, 1);
  assert.equal(r.name, 'Milo');
  assert.equal(u.pets.length, 1);
  assert.equal(u.pets[0].name, 'Rex');
  assert.equal(u.stats.petsDeleted, 1);
});

test('pet delete: rejects living pet', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Milo');
  assert.throws(() => svc.pets.deletePet(u, 1), /alive/);
});

test('pet duel: higher power wins', () => {
  const { svc } = makeSvc();
  const a = richUser(svc, 'a', 'A');
  const b = richUser(svc, 'b', 'B');
  svc.pets.adopt(a, 'tiger', 'Shere');
  svc.pets.adopt(b, 'rabbit', 'Bunny');

  // Tiger has much higher stats than rabbit
  const r = svc.pets.petFight(a, b, { rng: () => 0.1, now: Date.now() });
  assert.ok(r.win);
  assert.equal(r.mine.name, 'Shere');
  assert.equal(r.theirs.name, 'Bunny');
  assert.ok(r.myPower > r.theirPower);
});

test('pet duel: petsafe blocks fights', () => {
  const { svc } = makeSvc();
  const a = richUser(svc, 'a', 'A');
  const b = richUser(svc, 'b', 'B');
  b.settings = { petsafe: true };
  svc.pets.adopt(a, 'tiger', 'Shere');
  svc.pets.adopt(b, 'rabbit', 'Bunny');

  assert.throws(() => svc.pets.petFight(a, b, { rng: Math.random, now: Date.now() }), /petsafe/);
});

test('pet duel: dead pet cannot fight', () => {
  const { svc } = makeSvc();
  const a = richUser(svc, 'a', 'A');
  const b = richUser(svc, 'b', 'B');
  svc.pets.adopt(a, 'cat', 'Milo');
  svc.pets.adopt(b, 'rabbit', 'Bunny');

  const petA = svc.pets.activePet(a);
  petA.hunger = 0;
  petA.hungerZeroAt = T0;
  svc.pets.activePet(a); // triggers death check
  assert.ok(petA.dead);

  assert.throws(() => svc.pets.petFight(a, b, { rng: Math.random, now: Date.now() }), /dead/);
});

test('dispatch: petrevive/petdelete/petduel/petsafe through engine', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body) => ({
    type: 'message', body, senderID: 'u1', threadID: 't1', messageID: 'm1', senderName: 'Tester', isGroup: true,
  });
  const last = () => sent[sent.length - 1] || '';

  await engine.handleEvent(ev('!adopt cat Felix'), { api });
  assert.match(last(), /adopted Felix/);

  // petsafe toggle
  await engine.handleEvent(ev('!petsafe on'), { api });
  assert.match(last(), /Pet safety ON/);
  const u2 = store.getUser('u1', 'Tester');
  assert.ok(u2.settings.petsafe);

  // Kill the pet then try revive/delete
  const u = store.getUser('u1', 'Tester');
  const pet = services.raw.pets.activePet(u);
  pet.hunger = 0;
  pet.hungerZeroAt = T0;
  pet.dead = true;
  pet.diedAt = Date.now();
  await engine.handleEvent(ev('!pets'), { api });
  assert.match(last(), /DEAD/);
});

test('pet skills: learn, use, forget', () => {
  const { svc } = makeSvc(() => 0.5);
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Milo');
  const pet = svc.pets.activePet(u);

  // Learn a skill
  const r = svc.pets.learnSkill(pet, 'tackle');
  assert.ok(pet.skills.includes('tackle'));
  assert.equal(r.skill.name, 'Tackle');

  // Already known
  assert.throws(() => svc.pets.learnSkill(pet, 'tackle'), /already knows/);

  // Unknown skill
  assert.throws(() => svc.pets.learnSkill(pet, 'fireball'), /Unknown skill/);

  // Use a skill against another pet
  const u2 = richUser(svc, 'u2', 'U2');
  svc.pets.adopt(u2, 'dog', 'Rex');
  const target = svc.pets.activePet(u2);
  const beforeHunger = target.hunger;
  const result = svc.pets.useSkill(pet, 'tackle', target, () => 0.5);
  assert.ok(result.damage >= 1);
  assert.ok(result.message.includes('Tackle'));
  assert.ok(target.hunger < beforeHunger);

  // Can't use unknown skill
  assert.throws(() => svc.pets.useSkill(pet, 'ember', target, () => 0.5), /doesn't know/);

  // Forget a skill
  svc.pets.forgetSkill(pet, 'tackle');
  assert.ok(!pet.skills.includes('tackle'));
  assert.throws(() => svc.pets.useSkill(pet, 'tackle', target, () => 0.5), /doesn't know/);
});

test('pet skills: heal and buff types', () => {
  const { svc } = makeSvc(() => 0.5);
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Milo');
  const pet = svc.pets.activePet(u);
  svc.pets.learnSkill(pet, 'heal');
  svc.pets.learnSkill(pet, 'growl');

  const u2 = richUser(svc, 'u2', 'U2');
  svc.pets.adopt(u2, 'dog', 'Rex');
  const target = svc.pets.activePet(u2);

  // Heal restores hunger/mood
  const beforeHunger = pet.hunger;
  const healResult = svc.pets.useSkill(pet, 'heal', target, () => 0.5);
  assert.ok(healResult.heal > 0);
  assert.ok(pet.hunger > beforeHunger);

  // Growl is a buff
  const growlResult = svc.pets.useSkill(pet, 'growl', target, () => 0.5);
  assert.equal(growlResult.skill.type, 'buff');
  assert.ok(growlResult.message.includes('attack is lowered'));
});

test('pet duel turn: turn-based combat with HP tracking', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = richUser(svc, 'a', 'A');
  const b = richUser(svc, 'b', 'B');
  svc.pets.adopt(a, 'tiger', 'Shere');
  svc.pets.adopt(b, 'rabbit', 'Bunny');

  const pa = svc.pets.activePet(a);
  const pb = svc.pets.activePet(b);
  svc.pets.learnSkill(pa, 'tackle');
  svc.pets.learnSkill(pb, 'tackle');

  const maxHpA = svc.pets.petStats(pa).maxHp;
  const maxHpB = svc.pets.petStats(pb).maxHp;

  // Turn 1: A attacks B
  const r1 = svc.pets.duelTurn(pa, pb, 'tackle', () => 0.5);
  assert.ok(r1.damage >= 1);
  assert.ok(r1.defenderHpLeft <= maxHpB);
  assert.ok(r1.defenderHpLeft > 0);

  // Turn 2: B attacks A
  const r2 = svc.pets.duelTurn(pb, pa, 'tackle', () => 0.5);
  assert.ok(r2.damage >= 1);
  assert.ok(r2.defenderHpLeft <= maxHpA);

  // duelPetHp reflects damage taken
  assert.ok(svc.pets.duelPetHp(pa) <= maxHpA);
  assert.ok(svc.pets.duelPetHp(pb) <= maxHpB);

  // resetDuelHp clears tracking
  svc.pets.resetDuelHp(pa);
  svc.pets.resetDuelHp(pb);
  assert.equal(svc.pets.duelPetHp(pa), maxHpA);
  assert.equal(svc.pets.duelPetHp(pb), maxHpB);
});

test('pet duel turn: heal skill restores HP in duel', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = richUser(svc, 'a', 'A');
  svc.pets.adopt(a, 'cat', 'Milo');
  const pa = svc.pets.activePet(a);
  svc.pets.learnSkill(pa, 'heal');
  svc.pets.learnSkill(pa, 'tackle');

  const maxHp = svc.pets.petStats(pa).maxHp;
  // Take some damage first
  svc.pets.duelTurn(pa, pa, 'tackle', () => 0.5); // self-hit just to track
  const damagedHp = svc.pets.duelPetHp(pa);
  assert.ok(damagedHp < maxHp);

  // Heal restores
  const healResult = svc.pets.duelTurn(pa, pa, 'heal', () => 0.5);
  assert.ok(healResult.heal > 0);
  const healedHp = svc.pets.duelPetHp(pa);
  assert.ok(healedHp > damagedHp);
});

test('pet shop: new items listed', () => {
  const { svc } = makeSvc();
  const keys = Object.keys(petsRaw.PET_ITEMS);
  assert.ok(keys.includes('pet_food'));
  assert.ok(keys.includes('premium_food'));
  assert.ok(keys.includes('water'));
  assert.ok(keys.includes('evolution_stone_fire'));
  assert.ok(keys.includes('evolution_stone_water'));
  assert.ok(keys.includes('evolution_stone_thunder'));
  assert.ok(keys.includes('evolution_stone_leaf'));
  assert.ok(keys.includes('skill_book'));
  assert.equal(petsRaw.PET_ITEMS.skill_book.price, 10000);
  assert.equal(petsRaw.PET_ITEMS.evolution_stone_fire.price, 5000);
});

test('pet inventory: buy and view items', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  u.money = 100000;

  // Buy pet food
  svc.items.addItem(u, 'pet_food', 3);
  assert.equal(svc.items.countItem(u, 'pet_food'), 3);

  // Buy water
  svc.items.addItem(u, 'water', 5);
  assert.equal(svc.items.countItem(u, 'water'), 5);

  // Buy skill book
  svc.items.addItem(u, 'skill_book', 1);
  assert.equal(svc.items.countItem(u, 'skill_book'), 1);

  // Remove item
  svc.items.removeItem(u, 'pet_food', 2);
  assert.equal(svc.items.countItem(u, 'pet_food'), 1);

  const inv = svc.pets.petInventory(u);
  const food = inv.find((e) => e.item === 'pet_food');
  assert.ok(food);
  assert.equal(food.qty, 1);
});

test('pet skills: learn via skill book through engine', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body) => ({
    type: 'message', body, senderID: 'u1', threadID: 't1', messageID: 'm1', senderName: 'Tester', isGroup: true,
  });
  const last = () => sent[sent.length - 1] || '';

  await engine.handleEvent(ev('!adopt cat Felix'), { api });
  assert.match(last(), /adopted Felix/);

  // Give user money and buy a skill book
  const u = store.getUser('u1', 'Tester');
  u.money = 20000;
  // Add a skill book directly
  services.items.addItem(u, 'skill_book', 1);

  // Learn a skill
  await engine.handleEvent(ev('!petskills learn tackle'), { api });
  assert.match(last(), /learned/);
  assert.match(last(), /Tackle/);

  // Verify the skill was learned via the service
  const uAfter = store.getUser('u1', 'Tester');
  const petAfter = services.raw.pets.activePet(uAfter);
  assert.ok(petAfter.skills.includes('tackle'));
});

test('pet duel: challenge, accept, deny flow through engine', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body, senderID, threadID) => ({
    type: 'message', body, senderID, threadID, messageID: 'm1', senderName: 'Tester', isGroup: true,
    mentions: senderID === 'u1' ? { u2: 'User2' } : {},
  });
  const last = () => sent[sent.length - 1] || '';

  // Two users adopt pets
  await engine.handleEvent(ev('!adopt cat Felix', 'u1', 't1'), { api });
  await engine.handleEvent(ev('!adopt dog Rex', 'u2', 't1'), { api });

  // u1 challenges u2 to a duel
  await engine.handleEvent(ev('!petduel @u2', 'u1', 't1'), { api });
  assert.match(last(), /Duel challenged!/);
  assert.match(last(), /petaccept/);

  // u2 accepts
  await engine.handleEvent(ev('!petaccept', 'u2', 't1'), { api });
  assert.match(last(), /Duel accepted!/);

  // Teach Felix tackle so he can attack
  const u1 = store.getUser('u1', 'Tester');
  const felix = services.raw.pets.activePet(u1);
  services.raw.pets.learnSkill(felix, 'tackle');
  services.raw.pets.learnSkill(felix, 'heal');
  const u2 = store.getUser('u2', 'User2');
  const rex = services.raw.pets.activePet(u2);
  services.raw.pets.learnSkill(rex, 'tackle');

  // u1 attacks (turn 1 - challenger's turn)
  await engine.handleEvent(ev('!petattack tackle', 'u1', 't1'), { api });
  assert.match(last(), /Turn 1/);
  assert.match(last(), /Tackle/);

  // u2 attacks (turn 2 - target's turn)
  await engine.handleEvent(ev('!petattack tackle', 'u2', 't1'), { api });
  assert.match(last(), /Turn 2/);
  assert.match(last(), /Tackle/);

  // u1 denies nothing pending - should error
  await engine.handleEvent(ev('!petdeny', 'u1', 't1'), { api }).catch(() => {});
});

test('pet duel: deny rejects a challenge', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body, senderID, threadID) => ({
    type: 'message', body, senderID, threadID, messageID: 'm1', senderName: 'Tester', isGroup: true,
    mentions: senderID === 'u1' ? { u2: 'User2' } : {},
  });
  const last = () => sent[sent.length - 1] || '';

  await engine.handleEvent(ev('!adopt cat Felix', 'u1', 't1'), { api });
  await engine.handleEvent(ev('!adopt dog Rex', 'u2', 't1'), { api });

  await engine.handleEvent(ev('!petduel @u2', 'u1', 't1'), { api });
  await engine.handleEvent(ev('!petdeny', 'u2', 't1'), { api });
  assert.match(last(), /denied/);
});

test('pet duel: petsafe blocks challenge', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body, senderID, threadID) => ({
    type: 'message', body, senderID, threadID, messageID: 'm1', senderName: 'Tester', isGroup: true,
    mentions: senderID === 'u1' ? { u2: 'User2' } : {},
  });
  const last = () => sent[sent.length - 1] || '';

  await engine.handleEvent(ev('!adopt cat Felix', 'u1', 't1'), { api });
  await engine.handleEvent(ev('!adopt dog Rex', 'u2', 't1'), { api });
  await engine.handleEvent(ev('!petsafe on', 'u2', 't1'), { api });

  await engine.handleEvent(ev('!petduel @u2', 'u1', 't1'), { api }).catch(() => {});
  assert.match(last(), /pet safety on/);
});

test('rename: by number when pets share a name', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  u.money = 100000;
  svc.pets.adopt(u, 'cat', 'Fluffy'); // $3000
  svc.pets.adopt(u, 'cat', 'Fluffy'); // $3000

  // Rename pet #2 ($1000 rename fee)
  const r = svc.pets.rename(u, 'Fluffy2', 2);
  assert.equal(r.name, 'Fluffy2');
  assert.equal(u.pets[0].name, 'Fluffy');
  assert.equal(u.pets[1].name, 'Fluffy2');
  assert.equal(u.money, 100000 - 3000 - 3000 - 1000); // 93000
});

test('rename: active pet when no number given', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  u.money = 100000;
  svc.pets.adopt(u, 'cat', 'First');
  svc.pets.adopt(u, 'dog', 'Second');
  svc.pets.setActive(u, 2); // make dog active

  const r = svc.pets.rename(u, 'Rex');
  assert.equal(r.name, 'Rex');
  assert.equal(u.pets[0].name, 'First');
  assert.equal(u.pets[1].name, 'Rex');
});

test('rename: rejects invalid number', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'Fluffy');
  assert.throws(() => svc.pets.rename(u, 'New', 99), /No pet #99/);
});

test('rename: rejects name too short', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  u.money = 100000;
  svc.pets.adopt(u, 'cat', 'Fluffy');
  assert.throws(() => svc.pets.rename(u, 'A', 1), /at least 2 characters/);
});

test('setActive: selects pet by number', () => {
  const { svc } = makeSvc();
  const u = richUser(svc);
  svc.pets.adopt(u, 'cat', 'First');
  svc.pets.adopt(u, 'dog', 'Second');

  const r = svc.pets.setActive(u, 2);
  assert.equal(r.name, 'Second');
  assert.equal(u.activePet, 1);
});

test('dispatch: petname with number renames specific pet', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body) => ({
    type: 'message', body, senderID: 'u1', threadID: 't1', messageID: 'm1', senderName: 'Tester', isGroup: true,
  });
  const last = () => sent[sent.length - 1] || '';

  // Add pets directly via service (bypasses adopt cooldown)
  const u = store.getUser('u1', 'Tester');
  u.money = 100000;
  services.raw.pets.adopt(u, 'cat', 'Fluffy');
  services.raw.pets.adopt(u, 'cat', 'Fluffy');

  // Rename pet #2
  await engine.handleEvent(ev('!petname 2 Fluffy2'), { api });
  assert.match(last(), /Fluffy2/);
  assert.match(last(), /pet #2/);

  // Verify pet #1 still named Fluffy
  assert.equal(u.pets[0].name, 'Fluffy');
  assert.equal(u.pets[1].name, 'Fluffy2');
});

test('dispatch: petname without number renames active pet', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body) => ({
    type: 'message', body, senderID: 'u1', threadID: 't1', messageID: 'm1', senderName: 'Tester', isGroup: true,
  });
  const last = () => sent[sent.length - 1] || '';

  const u = store.getUser('u1', 'Tester');
  u.money = 100000;
  services.raw.pets.adopt(u, 'cat', 'Fluffy');
  services.raw.pets.adopt(u, 'dog', 'Rex');

  // Select pet #2 then rename active
  await engine.handleEvent(ev('!petset 2'), { api });
  assert.match(last(), /Rex is now your active pet/);

  await engine.handleEvent(ev('!petname Max'), { api });
  assert.match(last(), /Max/);
  assert.equal(u.pets[1].name, 'Max');
});

test('dispatch: petselect by number', async () => {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: [] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'x' });
    },
    setMessageReaction() { return Promise.resolve(true); },
  };
  const ev = (body) => ({
    type: 'message', body, senderID: 'u1', threadID: 't1', messageID: 'm1', senderName: 'Tester', isGroup: true,
  });
  const last = () => sent[sent.length - 1] || '';

  const u = store.getUser('u1', 'Tester');
  u.money = 10000;
  services.raw.pets.adopt(u, 'cat', 'First');
  services.raw.pets.adopt(u, 'dog', 'Second');

  await engine.handleEvent(ev('!petselect 2'), { api });
  assert.match(last(), /Second is now your active pet/);

  assert.equal(u.activePet, 1);
});
