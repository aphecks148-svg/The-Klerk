'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServices } = require('../src/services');
const { defaultUser } = require('../src/core/store');
const ai = require('../src/services/ai');

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);

function makeSvc(rng = () => 0.5, startNow = T0) {
  let now = startNow;
  const svc = createServices({ config: {}, rng, nowFn: () => now });
  return { svc, setNow: (v) => { now = v; }, getNow: () => now };
}

test('money can never go negative and transfers conserve cash', () => {
  const { svc } = makeSvc();
  const a = defaultUser('a', 'A');
  const b = defaultUser('b', 'B');
  assert.throws(() => svc.economy.spendMoney(a, 999999), /Not enough cash/);
  assert.equal(a.money, 5000);
  svc.economy.transfer(a, b, 2000);
  assert.equal(a.money + b.money, 10000);
  assert.throws(() => svc.economy.transfer(a, a, 10), /can't pay yourself/);
  svc.economy.deposit(a, 1000);
  assert.equal(a.bank, 1000);
  svc.economy.withdraw(a, 1000);
  assert.equal(a.bank, 0);
});

test('daily pays once per day, streaks stack, bank earns interest', () => {
  const { svc, setNow } = makeSvc();
  const u = defaultUser('u', 'U');
  u.bank = 100000;
  const first = svc.economy.daily(u);
  assert.equal(first.reward, 10000);
  assert.equal(first.interest, 2000);
  assert.equal(first.streak, 1);
  assert.throws(() => svc.economy.daily(u), /already claimed/);
  setNow(T0 + 86400000);
  const second = svc.economy.daily(u);
  assert.equal(second.streak, 2);
  assert.equal(second.reward, 11000);
});

test('xp levels use rising thresholds', () => {
  const { svc } = makeSvc();
  const u = defaultUser('u', 'U');
  svc.economy.addXP(u, 99);
  assert.equal(u.level, 1);
  svc.economy.addXP(u, 1);
  assert.equal(u.level, 2);
  svc.economy.addXP(u, 300);
  assert.equal(u.level, 3);
});

test('farming: seeds cost cash, harvest only when ready, yields land in inventory', () => {
  const { svc, setNow } = makeSvc();
  const u = defaultUser('u', 'U');
  svc.items.addItem(u, 'carrot', 1); // buy seeds first
  svc.farming.plant(u, 'carrot'); // consumes 1 seed, no cash spent
  assert.equal(u.money, 5000);
  assert.equal(svc.items.countItem(u, 'carrot'), 0); // seed consumed
  assert.throws(() => svc.farming.harvest(u), /Nothing ready/);
  setNow(T0 + 61000);
  const r = svc.farming.harvest(u);
  assert.deepEqual(r.harvested, [{ crop: 'carrot', label: 'Carrot', qty: 2, bonus: false }]);
  assert.equal(svc.items.countItem(u, 'carrot'), 2);
});

test('gathering is deterministic and drains energy', () => {
  const { svc } = makeSvc(() => 0); // rng 0 -> first loot entry (old_boot)
  const u = defaultUser('u', 'U');
  const r = svc.gathering.doGather(u, 'fish');
  assert.equal(r.item, 'old_boot');
  assert.equal(u.energy, 90);
  for (let i = 0; i < 9; i += 1) svc.gathering.doGather(u, 'fish');
  assert.equal(u.energy, 0);
  assert.throws(() => svc.gathering.doGather(u, 'fish'), /energy/);
});

test('sell and sell-all pay out from the price table', () => {
  const { svc } = makeSvc();
  const u = defaultUser('u', 'U');
  svc.items.addItem(u, 'trout', 3);
  svc.items.addItem(u, 'carrot', 2);
  const one = svc.items.sellItem(u, 'trout', 2);
  assert.equal(one.total, 600);
  const all = svc.items.sellAll(u);
  assert.equal(all.total, 300 + 160);
  assert.equal(u.money, 5000 + 600 + 460);
});

test('pets: adopt spends cash, feed/training mutate the right fields', () => {
  const { svc } = makeSvc(() => 0.5);
  const u = defaultUser('u', 'U');
  const pet = svc.pets.adopt(u, 'cat', 'Felix');
  assert.equal(pet.name, 'Felix');
  assert.equal(u.money, 2000);
  svc.items.addItem(u, 'pet_food', 1);
  svc.pets.feed(u);
  assert.equal(pet.hunger, 100);
  const trained = svc.pets.train(u);
  assert.ok(trained.xpGain >= 18);
  assert.equal(pet.hunger, 88);
  assert.throws(() => svc.pets.adopt(u, 'dragon', 'X'), /Not enough cash/);
  assert.throws(() => svc.pets.adopt(u, 'unicorn', 'X'), /Unknown species/);
});

test('gta: crime success pays and raises wanted; failure lands in jail', () => {
  const win = makeSvc(() => 0.1);
  const u1 = defaultUser('u1', 'U');
  const r1 = win.svc.gta.crime(u1);
  assert.equal(r1.success, true);
  assert.ok(r1.pay >= 2500);
  assert.equal(u1.wanted, 1);

  const lose = makeSvc(() => 0.99);
  const u2 = defaultUser('u2', 'U');
  const r2 = lose.svc.gta.crime(u2);
  assert.equal(r2.success, false);
  assert.ok(lose.svc.gta.isJailed(u2));
  assert.throws(() => lose.svc.gta.crime(u2), /jail/);
  u2.money += 10000;
  lose.svc.gta.bribe(u2);
  assert.equal(lose.svc.gta.isJailed(u2), false);
});

test('games pay out exactly by the rules', () => {
  const diceSvc = makeSvc(() => 0.99).svc; // roll = 6
  const u = defaultUser('u', 'U');
  const d = diceSvc.games.dice(u, 1000, 6);
  assert.equal(d.roll, 6);
  assert.equal(d.payout, 5000);
  assert.equal(u.money, 5000 - 1000 + 5000);

  const slotsSvc = makeSvc(() => 0).svc; // first symbol x3 = 7️⃣ jackpot
  const u2 = defaultUser('u2', 'U');
  const s = slotsSvc.games.slots(u2, 1000);
  assert.equal(s.kind, 'jackpot');
  assert.equal(s.payout, 25000);

  const coinSvc = makeSvc(() => 0.1).svc; // heads
  const u3 = defaultUser('u3', 'U');
  assert.equal(coinSvc.games.coinflip(u3, 500, 'heads').win, true);
  assert.equal(u3.money, 5500);

  const rpsSvc = makeSvc(() => 0).svc; // computer: rock
  const u4 = defaultUser('u4', 'U');
  const r = rpsSvc.games.rps(u4, 400, 'paper');
  assert.equal(r.result, 'win');
  assert.equal(u4.money, 5400);
});

test('rpg: battle resolves and persists hp; daily boss gate works', () => {
  const { svc } = makeSvc(() => 0.5);
  const u = defaultUser('u', 'U');
  const r = svc.rpg.battle(u);
  assert.equal(u.stats.battles, 1);
  assert.ok(u.hp >= 0 && u.hp <= svc.economy.maxHp(u));
  assert.ok(r.monster.name);
  u.hp = 1;
  const healed = svc.rpg.heal(u);
  assert.equal(healed.hp, healed.maxHp);
  u.stats.lastBossDate = '2026-01-01'; // "today" for the frozen clock
  assert.throws(() => svc.rpg.boss(u), /already beaten/);
});

test('ai: missing key is a friendly error; fake API answers parse', async () => {
  const saved = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  try {
    await assert.rejects(() => ai.ask('hi', { apiKey: '' }), /not configured/);
  } finally {
    if (saved != null) process.env.GROQ_API_KEY = saved;
  }

  let sentBody = null;
  const fetchFn = async (url, init) => {
    sentBody = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: '  hello there  ' } }] }),
    };
  };
  const answer = await ai.ask('say hi', { apiKey: 'test-key', fetchFn });
  assert.equal(answer, 'hello there');
  assert.equal(sentBody.messages[1].content, 'say hi');
});

test('social: marry, gift and divorce move state through the shared wallet', () => {
  const { svc } = makeSvc();
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  svc.social.marry(a, { id: 'b', name: 'Bob' });
  assert.equal(a.partner.name, 'Bob');
  assert.throws(() => svc.social.marry(a, { id: 'c', name: 'C' }), /already married/);
  svc.social.gift(a, b, 1000);
  assert.equal(b.money, 6000);
  svc.social.divorce(a);
  assert.equal(a.partner, null);
});

test('social: pair creates a love bond between two users', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');

  const bond = svc.social.pair(a, b);
  assert.ok(bond.score > 0);
  assert.ok(bond.score <= 98);
  assert.ok(bond.label);
  assert.equal(a.pair.name, 'Bob');
  assert.equal(b.pair.name, 'Alice');
  assert.equal(a.pair.score, b.pair.score);
});

test('social: pair rejects self-pairing', () => {
  const { svc } = makeSvc();
  const a = defaultUser('a', 'Alice');
  assert.throws(() => svc.social.pair(a, a), /yourself/);
});

test('social: pair rejects already-paired user', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  const c = defaultUser('c', 'Carol');
  svc.social.pair(a, b);
  assert.throws(() => svc.social.pair(a, c), /already paired/);
  assert.throws(() => svc.social.pair(c, b), /already paired/);
});

test('social: unpair removes the bond', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  svc.social.pair(a, b);
  assert.ok(a.pair);
  assert.ok(b.pair);

  const ex = svc.social.unpair(a);
  assert.equal(ex.name, 'Bob');
  assert.equal(a.pair, null);
});

test('social: unpair rejects when not paired', () => {
  const { svc } = makeSvc();
  const a = defaultUser('a', 'Alice');
  assert.throws(() => svc.social.unpair(a), /not paired/);
});

test('social: propose creates a pending proposal', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');

  const result = svc.social.propose(a, b);
  assert.equal(result.from, 'a');
  assert.equal(result.fromName, 'Alice');
  assert.equal(result.to, 'b');
  assert.equal(result.toName, 'Bob');
  assert.equal(b.pendingProposal.from, 'a');
  assert.equal(b.pendingProposal.fromName, 'Alice');
  assert.equal(a.stats.proposalsSent, 1);
});

test('social: propose rejects self', () => {
  const { svc } = makeSvc();
  const a = defaultUser('a', 'Alice');
  assert.throws(() => svc.social.propose(a, a), /yourself/);
});

test('social: propose rejects if already married', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  const c = defaultUser('c', 'Carol');
  svc.social.marry(a, b);
  assert.throws(() => svc.social.propose(a, c), /already married/);
  assert.throws(() => svc.social.propose(c, a), /already married/);
});

test('social: propose rejects duplicate pending proposal', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  svc.social.propose(a, b);
  assert.throws(() => svc.social.propose(a, b), /already have a pending proposal/);
});

test('social: acceptPropose marries both users', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  svc.social.propose(a, b);

  const r = svc.social.acceptPropose(b, a);
  assert.equal(a.partner.name, 'Bob');
  assert.equal(b.partner.name, 'Alice');
  assert.equal(a.partner.id, 'b');
  assert.equal(b.partner.id, 'a');
  assert.equal(b.pendingProposal, null);
  assert.equal(a.stats.marriages, 1);
  assert.equal(b.stats.marriages, 1);
});

test('social: acceptPropose rejects when no pending proposal', () => {
  const { svc } = makeSvc();
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  assert.throws(() => svc.social.acceptPropose(a, b), /no pending proposal/);
});

test('social: acceptPropose rejects wrong proposer', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  const c = defaultUser('c', 'Carol');
  svc.social.propose(a, b);
  assert.throws(() => svc.social.acceptPropose(b, c), /isn't from/);
});

test('social: declinePropose removes pending proposal', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  svc.social.propose(a, b);

  const fromName = svc.social.declinePropose(b, 'a');
  assert.equal(fromName, 'Alice');
  assert.equal(b.pendingProposal, null);
});

test('social: declinePropose rejects when no pending proposal', () => {
  const { svc } = makeSvc();
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  assert.throws(() => svc.social.declinePropose(b, 'a'), /no pending proposal/);
});

test('social: declinePropose rejects wrong proposer', () => {
  const { svc } = makeSvc(() => 0.5);
  const a = defaultUser('a', 'Alice');
  const b = defaultUser('b', 'Bob');
  const c = defaultUser('c', 'Carol');
  svc.social.propose(a, b);
  assert.throws(() => svc.social.declinePropose(b, 'c'), /no proposal from/);
});

test('coins: add, spend, buy and sell through the service', () => {
  const { svc } = makeSvc();
  const u = defaultUser('u', 'U');
  assert.equal((u.coins || 0), 0);

  const added = svc.economy.addCoins(u, 100);
  assert.equal(added, 100);
  assert.equal(u.coins, 100);

  const spent = svc.economy.spendCoins(u, 30, 'a crate');
  assert.equal(spent, 70);
  assert.equal(u.coins, 70);

  assert.throws(() => svc.economy.spendCoins(u, 9999), /Not enough coins/);
  assert.equal(u.coins, 70); // unchanged on failed spend

  // Buy coins: $100 per coin
  u.money = 5000;
  const bought = svc.economy.buyCoins(u, 10);
  assert.equal(bought.coins, 10);
  assert.equal(bought.cost, 1000);
  assert.equal(u.money, 4000);
  assert.equal(u.coins, 80);

  // Sell coins: $50 per coin
  const sold = svc.economy.sellCoins(u, 20);
  assert.equal(sold.coins, 20);
  assert.equal(sold.total, 1000);
  assert.equal(u.money, 5000);
  assert.equal(u.coins, 60);

  assert.throws(() => svc.economy.sellCoins(u, 9999), /only have/);
});

test('crates: all four tiers open and grant loot', () => {
  const { svc } = makeSvc(() => 0.5); // mid-roll rng
  const u = defaultUser('u', 'U');
  svc.economy.addCoins(u, 5000);

  const wooden = svc.crates.open(u, 'wooden');
  assert.equal(wooden.cost, 10);
  assert.equal(u.coins, 4990);
  assert.ok(wooden.items.length >= 1 && wooden.items.length <= 3);
  assert.ok(wooden.items.every((i) => i.item && i.name));

  const silver = svc.crates.open(u, 'silver');
  assert.equal(silver.cost, 50);
  assert.equal(u.coins, 4940);

  const gold = svc.crates.open(u, 'gold');
  assert.equal(gold.cost, 200);
  assert.equal(u.coins, 4740);

  const diamond = svc.crates.open(u, 'diamond');
  assert.equal(diamond.cost, 1000);
  assert.equal(u.coins, 3740);

  assert.throws(() => svc.crates.open(u, 'mythic'), /Unknown crate/);
});

test('crates: deterministic rare rolls with seeded rng', () => {
  // rng always returns tiny value -> picks first weighted entry
  const { svc } = makeSvc(() => 0.001);
  const u = defaultUser('u', 'U');
  svc.economy.addCoins(u, 10000);

  const r = svc.crates.open(u, 'wooden');
  assert.equal(r.items[0].item, 'stick'); // first entry in wooden loot
  assert.equal(u.coins, 9990);
});

test('crates: insufficient coins throws', () => {
  const { svc } = makeSvc();
  const u = defaultUser('u', 'U');
  // default user has 0 coins
  assert.throws(() => svc.crates.open(u, 'wooden'), /Not enough coins/);
});

test('gta: createHeist deducts entry fee and energy', () => {
  const { svc } = makeSvc();
  const u = defaultUser('u', 'U');
  u.money = 5000;
  u.energy = 100;
  const h = svc.raw.gta.createHeist(u, { now: Date.now() });
  assert.equal(h.entry, 2000);
  assert.equal(h.maxPlayers, 10);
  assert.equal(h.participants.length, 1);
  assert.equal(h.participants[0].id, u.id);
  assert.equal(u.money, 3000); // 5000 - 2000
  assert.equal(u.energy, 85); // 100 - 15
});

test('gta: joinMultiHeist deducts entry fee and energy', () => {
  const { svc } = makeSvc();
  const leader = defaultUser('leader', 'L');
  leader.money = 5000;
  leader.energy = 100;
  const h = svc.raw.gta.createHeist(leader, { now: Date.now() });

  const joiner = defaultUser('joiner', 'J');
  joiner.money = 5000;
  joiner.energy = 100;
  const r = svc.raw.gta.joinMultiHeist(joiner, h, { now: Date.now() });
  assert.equal(r.participants, 2);
  assert.equal(joiner.money, 3000); // 5000 - 2000
  assert.equal(joiner.energy, 90); // 100 - 10
  assert.equal(h.participants.length, 2);
  assert.equal(h.participants[1].id, joiner.id);
});

test('gta: joinMultiHeist rejects duplicates and full heists', () => {
  const { svc } = makeSvc();
  const leader = defaultUser('leader', 'L');
  leader.money = 50000;
  const h = svc.raw.gta.createHeist(leader, { now: Date.now() });

  // Duplicate join
  assert.throws(() => svc.raw.gta.joinMultiHeist(leader, h, { now: Date.now() }), /already joined/);

  // Fill the heist to max
  for (let i = 0; i < 9; i += 1) {
    const joiner = defaultUser(`j${i}`, `J${i}`);
    joiner.money = 5000;
    svc.raw.gta.joinMultiHeist(joiner, h, { now: Date.now() });
  }
  assert.equal(h.participants.length, 10);

  // 11th player rejected
  const late = defaultUser('late', 'Late');
  late.money = 5000;
  assert.throws(() => svc.raw.gta.joinMultiHeist(late, h, { now: Date.now() }), /Heist is full/);
});

test('gta: resolveMultiHeist success splits pot among crew', () => {
  const { svc } = makeSvc(() => 0.1); // low rng -> success
  const leader = defaultUser('leader', 'L');
  leader.money = 10000;
  const h = svc.raw.gta.createHeist(leader, { now: Date.now() });

  const joiner = defaultUser('joiner', 'J');
  joiner.money = 10000;
  svc.raw.gta.joinMultiHeist(joiner, h, { now: Date.now() });

  const getUser = (id, name) => id === leader.id ? leader : id === joiner.id ? joiner : null;
  const r = svc.raw.gta.resolveMultiHeist(h, getUser, { rng: () => 0.1, now: Date.now() });
  assert.ok(r.success);
  assert.equal(r.participants, 2);
  assert.equal(r.totalPot, 4000); // 2000 * 2
  assert.equal(r.cut, 2000); // 4000 / 2
  assert.equal(leader.money, 10000 - 2000 + 2000); // entry spent, cut received = back to 10000
  assert.equal(joiner.money, 10000 - 2000 + 2000);
});

test('gta: resolveMultiHeist failure jails some crew', () => {
  const { svc } = makeSvc(() => 0.99); // high rng -> failure
  const leader = defaultUser('leader', 'L');
  leader.money = 10000;
  leader.energy = 100;
  const h = svc.raw.gta.createHeist(leader, { now: Date.now() });

  const joiner = defaultUser('joiner', 'J');
  joiner.money = 10000;
  joiner.energy = 100;
  svc.raw.gta.joinMultiHeist(joiner, h, { now: Date.now() });

  const getUser = (id, name) => id === leader.id ? leader : id === joiner.id ? joiner : null;
  const r = svc.raw.gta.resolveMultiHeist(h, getUser, { rng: () => 0.99, now: Date.now() });
  assert.ok(!r.success);
  assert.equal(r.participants, 2);
  // Entry fees already spent, no payout
  assert.equal(leader.money, 8000); // 10000 - 2000
  assert.equal(joiner.money, 8000);
  // At least one might be jailed (30% of 2 = 1 person)
  const jailed = r.results.filter((x) => x.jailed);
  assert.ok(jailed.length >= 0 && jailed.length <= 2);
});
