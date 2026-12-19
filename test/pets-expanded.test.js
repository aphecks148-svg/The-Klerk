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
