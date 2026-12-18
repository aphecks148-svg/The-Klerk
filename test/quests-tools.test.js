'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createServices } = require('../src/services');
const { defaultUser } = require('../src/core/store');
const { loadCommands } = require('../src/core/loader');
const { Store } = require('../src/core/store');
const { createEngine } = require('../src/engine');

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);

function makeSvc(rng = () => 0.5, startNow = T0) {
  let now = startNow;
  const svc = createServices({ config: {}, rng, nowFn: () => now });
  return { svc, setNow: (v) => { now = v; } };
}

test('tools: lazy defaults, upgrade spends cash and unlocks the bonus', () => {
  const { svc } = makeSvc();
  const u = defaultUser('u', 'U');
  delete u.tools; // simulate an older save
  const list = svc.tools.toolList(u);
  assert.equal(list.length, 4);
  assert.ok(list.every((t) => t.tierKey === 'basic' && t.bonus === 0));

  assert.throws(() => svc.tools.upgrade(u, 'rod'), /Not enough cash/);
  assert.equal(u.tools.rod, 'basic');

  u.money += 10000;
  const r = svc.tools.upgrade(u, 'fish'); // skill alias resolves to rod
  assert.equal(r.key, 'rod');
  assert.equal(r.to.key, 'reinforced');
  assert.equal(r.to.bonus, 5);
  assert.equal(u.money, 5000 + 10000 - 8000);
  assert.equal(svc.tools.toolBonus(u, 'fish'), 5);

  assert.throws(() => svc.tools.upgrade(u, 'laser'), /Unknown tool/);
  u.tools.rod = 'golden';
  assert.throws(() => svc.tools.upgrade(u, 'rod'), /already the best/);
});

test('gathering: upgraded rod rolls bonus loot (rng-driven)', () => {
  const { svc } = makeSvc(() => 0); // every roll is the minimum
  const u = defaultUser('u', 'U');
  u.money += 10000;
  svc.tools.upgrade(u, 'rod'); // reinforced = 5% bonus
  const r = svc.gathering.doGather(u, 'fish');
  assert.equal(r.item, 'old_boot');
  assert.ok(r.bonusLoot, 'expected a bonus drop at rng=0');
  assert.equal(r.bonusLoot.item, 'old_boot');
  assert.equal(svc.items.countItem(u, 'old_boot'), 2);
  assert.equal(r.tool.bonus, 5);
});

test('gathering: skill luck re-rolls a common drop into a rare one', () => {
  const seq = [0.5, 0, 0.99]; // main=trout, luck roll passes, re-roll=golden_fish
  const rng = () => (seq.length ? seq.shift() : 0.5);
  const { svc } = makeSvc(rng);
  const u = defaultUser('u', 'U');
  u.skills.fish = 4050; // skill level 10 -> 10% lucky chance
  const r = svc.gathering.doGather(u, 'fish');
  assert.equal(r.lucky, true);
  assert.equal(r.item, 'golden_fish');
  assert.equal(r.rare, true);
  assert.equal(svc.items.countItem(u, 'golden_fish'), 1);
  assert.equal(svc.items.countItem(u, 'trout'), 0);
});

test('farming: hoe bonus adds +1 crop on harvest', () => {
  const { svc, setNow } = makeSvc(() => 0);
  const u = defaultUser('u', 'U');
  u.tools.hoe = 'reinforced'; // 10% bonus, rng=0 always passes
  svc.items.addItem(u, 'carrot', 1); // buy seeds first
  svc.farming.plant(u, 'carrot'); // consumes 1 seed
  setNow(T0 + 61000);
  const r = svc.farming.harvest(u);
  assert.equal(r.harvested[0].qty, 3); // base 2 + hoe bonus 1
  assert.equal(r.harvested[0].bonus, true);
  assert.equal(svc.items.countItem(u, 'carrot'), 3);
});

test('quests: daily board is stable per day, claims pay through the wallet', () => {
  const { svc, setNow } = makeSvc();
  const u = defaultUser('u', 'U');

  const first = svc.quests.boardStatus(u);
  assert.equal(first.quests.length, 3);
  assert.equal(new Set(first.quests.map((q) => q.id)).size, 3);
  assert.deepEqual(svc.quests.boardStatus(u).quests.map((q) => q.id), first.quests.map((q) => q.id));

  assert.throws(() => svc.quests.claim(u, 1), /not complete/);
  assert.throws(() => svc.quests.claimBonus(u), /Finish all/);

  const q1 = first.quests[0];
  svc.quests.bump(u, q1.metric, q1.target);
  const before = u.money;
  const claimed = svc.quests.claim(u, 1);
  assert.equal(u.money - before, q1.rewardMoney);
  assert.equal(claimed.rewardMoney, q1.rewardMoney);
  assert.throws(() => svc.quests.claim(u, 1), /already claimed/);

  // Finish the rest and take the bonus chest.
  for (const idx of [2, 3]) {
    const q = svc.quests.boardStatus(u).quests[idx - 1];
    svc.quests.bump(u, q.metric, q.target);
    svc.quests.claim(u, idx);
  }
  const gemsBefore = u.gems || 0;
  const moneyBefore = u.money;
  const bonus = svc.quests.claimBonus(u);
  assert.equal(bonus.rewardMoney, 7500);
  assert.equal(u.money - moneyBefore, 7500);
  assert.equal((u.gems || 0) - gemsBefore, 1);
  assert.throws(() => svc.quests.claimBonus(u), /already claimed/);

  // Tomorrow: fresh board, zero progress.
  setNow(T0 + 86400000);
  const tomorrow = svc.quests.boardStatus(u);
  assert.notEqual(tomorrow.date, first.date);
  assert.ok(tomorrow.quests.every((q) => q.progress === 0 && !q.claimed));
  assert.equal(tomorrow.bonusClaimed, false);
});

test('quests: real actions through the factory advance the board', () => {
  const { svc } = makeSvc(() => 0.5);
  const u = defaultUser('u', 'U');
  svc.gathering.doGather(u, 'fish');
  svc.gathering.doGather(u, 'fish');
  const board = svc.quests.boardStatus(u);
  const gatherOrFish = board.quests.find((q) => ['gather', 'fish'].includes(q.metric));
  if (gatherOrFish) assert.ok(gatherOrFish.progress >= 2, `expected progress >= 2, got ${gatherOrFish.progress}`);
});

test('dispatch: !tools, !upgrade, !quests, !claim via mock api', async () => {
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

  await engine.handleEvent(ev('!tools'), { api });
  assert.match(last(), /Basic Rod/);
  assert.match(last(), /Reinforced Rod \$8,000/);

  await engine.handleEvent(ev('!upgrade rod'), { api });
  assert.match(last(), /Not enough cash/); // starter $5000 < $8000

  await engine.handleEvent(ev('!quests'), { api });
  assert.match(last(), /Daily Quests/);
  assert.match(last(), /bonus chest/i);

  await engine.handleEvent(ev('!claim 1'), { api });
  assert.match(last(), /not complete/);

  await engine.handleEvent(ev('!fish'), { api });
  assert.match(last(), /You reeled in/);
});
