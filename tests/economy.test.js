'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const RewardClaim = require('../models/RewardClaim');
const economy = require('../services/economyService');
const playerService = require('../services/playerService');

let replset;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  // Build indexes before concurrency tests; the unique idempotency index is
  // what makes duplicate requests safe.
  await Promise.all([User.init(), Transaction.init(), RewardClaim.init()]);
});

after(async () => {
  await mongoose.disconnect();
  if (replset) await replset.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Transaction.deleteMany({}), RewardClaim.deleteMany({})]);
});

async function makeUser(userId, name = 'Player') {
  return playerService.ensurePlayer(userId, name);
}

test('profile creation is idempotent and preserves money/name', async () => {
  const first = await makeUser('u1', 'Alice');
  assert.equal(first.name, 'Alice');
  assert.equal(first.wallet, 0);
  assert.equal(first.bank, 0);

  await economy.credit('u1', 50_000, { idempotencyKey: 'seed-1' });
  const second = await makeUser('u1', 'Alice');
  assert.equal(String(second._id), String(first._id));
  assert.equal(second.name, 'Alice');
  assert.equal(second.wallet, 50_000);

  const renamed = await makeUser('u1', 'Bob');
  assert.equal(renamed.name, 'Alice', 'ensurePlayer must not overwrite an existing name');

  const profile = await playerService.getProfile('u1');
  assert.equal(profile.total, 50_000);
  assert.equal(profile.wallet, 50_000);
  assert.equal(profile.bank, 0);
});

test('getProfile returns null for unknown players and 0 balances', async () => {
  assert.equal(await playerService.getProfile('nobody'), null);
  assert.equal(await economy.getBalance('nobody'), 0);
  assert.equal(await economy.getWallet('nobody'), 0);
  assert.equal(await economy.getBank('nobody'), 0);
});

test('credit, debit and ledger entries are consistent', async () => {
  await makeUser('u1');
  await economy.credit('u1', 50_000, { idempotencyKey: 'c1', action: 'test.credit' });
  assert.equal(await economy.getWallet('u1'), 50_000);

  await economy.debit('u1', 20_000, { idempotencyKey: 'd1', action: 'test.debit' });
  assert.equal(await economy.getWallet('u1'), 30_000);

  const rows = await Transaction.find({ userId: 'u1' }).sort({ createdAt: 1, _id: 1 }).lean();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].kind, 'credit');
  assert.equal(rows[0].amount, 50_000);
  assert.equal(rows[0].balanceAfter, 50_000);
  assert.equal(rows[1].kind, 'debit');
  assert.equal(rows[1].amount, -20_000);
  assert.equal(rows[1].balanceAfter, 30_000);
  assert.equal(rows[0].idempotencyKey, 'c1');
  assert.equal(rows[1].idempotencyKey, 'd1');
});

test('debit refuses overdrafts and leaves no ledger row', async () => {
  await makeUser('u1');
  await economy.credit('u1', 50_000, { idempotencyKey: 'seed' });
  await assert.rejects(
    economy.debit('u1', 50_001, { idempotencyKey: 'overdraft' }),
    (err) => err.code === 'INSUFFICIENT_FUNDS',
  );
  assert.equal(await economy.getWallet('u1'), 50_000);
  assert.equal(await Transaction.countDocuments({ userId: 'u1' }), 1);
});

test('move is atomic across wallet and bank with two ledger rows', async () => {
  await makeUser('u1');
  await economy.credit('u1', 300_000, { idempotencyKey: 'seed' });
  const result = await economy.move('u1', 'wallet', 'bank', 123_456, { idempotencyKey: 'move-1' });

  assert.equal(result.fromBalance, 176_544);
  assert.equal(result.toBalance, 123_456);
  assert.equal(await economy.getWallet('u1'), 176_544);
  assert.equal(await economy.getBank('u1'), 123_456);
  assert.equal(await economy.getBalance('u1'), 300_000);

  const rows = await Transaction.find({ userId: 'u1', action: 'move' }).sort({ _id: 1 }).lean();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].kind, 'transfer');
  assert.equal(rows[0].amount, -123_456);
  assert.equal(rows[0].idempotencyKey, 'move-1:out');
  assert.equal(rows[0].balanceAfter, 176_544);
  assert.equal(rows[1].kind, 'credit');
  assert.equal(rows[1].amount, 123_456);
  assert.equal(rows[1].idempotencyKey, 'move-1:in');
  assert.equal(rows[1].balanceAfter, 123_456);
});

test('move rolls back completely when the source cannot cover the amount', async () => {
  await makeUser('u1');
  await economy.credit('u1', 1_000, { idempotencyKey: 'seed' });
  await assert.rejects(
    economy.move('u1', 'wallet', 'bank', 2_000, { idempotencyKey: 'bad-move' }),
    (err) => err.code === 'INSUFFICIENT_FUNDS',
  );
  assert.equal(await economy.getWallet('u1'), 1_000);
  assert.equal(await economy.getBank('u1'), 0);
  assert.equal(await Transaction.countDocuments({ userId: 'u1' }), 1);
});

test('duplicate credit with the same idempotency key pays once', async () => {
  await makeUser('u1');
  const first = await economy.credit('u1', 50_000, { idempotencyKey: 'same-credit' });
  const second = await economy.credit('u1', 50_000, { idempotencyKey: 'same-credit' });

  assert.equal(first.idempotent, false);
  assert.equal(second.ok, true);
  assert.equal(second.idempotent, true);
  assert.equal(second.balanceAfter, 50_000);
  assert.equal(await economy.getWallet('u1'), 50_000);
  assert.equal(await Transaction.countDocuments({ userId: 'u1' }), 1);
});

test('duplicate debit with the same idempotency key debits once', async () => {
  await makeUser('u1');
  await economy.credit('u1', 100_000, { idempotencyKey: 'seed' });
  const first = await economy.debit('u1', 40_000, { idempotencyKey: 'same-debit' });
  const second = await economy.debit('u1', 40_000, { idempotencyKey: 'same-debit' });

  assert.equal(first.idempotent, false);
  assert.equal(second.idempotent, true);
  assert.equal(await economy.getWallet('u1'), 60_000);
  assert.equal(await Transaction.countDocuments({ userId: 'u1' }), 2);
});

test('concurrent duplicate credits pay exactly once', async () => {
  await makeUser('u1');
  const results = await Promise.all([
    economy.credit('u1', 75_000, { idempotencyKey: 'race-credit' }),
    economy.credit('u1', 75_000, { idempotencyKey: 'race-credit' }),
  ]);

  assert.equal(results.every((r) => r.ok), true);
  assert.equal(await economy.getWallet('u1'), 75_000);
  assert.equal(await Transaction.countDocuments({ userId: 'u1' }), 1);
});

test('concurrent duplicate claims pay exactly once per period', async () => {
  await makeUser('u1');
  const results = await Promise.all([
    economy.claimDaily('u1', 25_000, { idempotencyKey: 'claim-u1-daily' }),
    economy.claimDaily('u1', 25_000, { idempotencyKey: 'claim-u1-daily' }),
  ]);

  assert.equal(results.every((r) => r.ok), true);
  assert.equal(await economy.getWallet('u1'), 25_000);
  assert.equal(await RewardClaim.countDocuments({ userId: 'u1' }), 1);
});

test('claims are separate per period and store the period key', async () => {
  await makeUser('u1');
  const daily = await economy.claimDaily('u1', 10_000, { idempotencyKey: 'k-daily' });
  const weekly = await economy.claimWeekly('u1', 20_000, { idempotencyKey: 'k-weekly' });
  const monthly = await economy.claimMonthly('u1', 30_000, { idempotencyKey: 'k-monthly' });

  assert.equal(daily.period, 'daily');
  assert.equal(weekly.period, 'weekly');
  assert.equal(monthly.period, 'monthly');
  assert.equal(await economy.getWallet('u1'), 60_000);
  assert.equal(await RewardClaim.countDocuments({ userId: 'u1' }), 3);

  const dailyClaim = await RewardClaim.findById('k-daily').lean();
  assert.equal(dailyClaim.periodKey, daily.periodKey);
  assert.match(dailyClaim.periodKey, /^\d{4}-\d{2}-\d{2}$/);
});

test('claim without an explicit key is stable per player/period', async () => {
  await makeUser('u1');
  const first = await economy.claimDaily('u1', 10_000);
  const second = await economy.claimDaily('u1', 10_000);
  assert.equal(first.idempotent, false);
  assert.equal(second.idempotent, true);
  assert.equal(await economy.getWallet('u1'), 10_000);
});

test('invalid amounts, keys, periods and fields are rejected without writes', async () => {
  await makeUser('u1');
  await economy.credit('u1', 1_000, { idempotencyKey: 'seed' });

  for (const amount of [0, -1, 1.5, NaN, Infinity, 1e20]) {
    await assert.rejects(
      economy.credit('u1', amount, { idempotencyKey: 'bad-amount' }),
      (err) => err.code === 'INVALID_AMOUNT',
      `amount ${amount} should be rejected`,
    );
  }

  for (const key of ['', '   ', 42, 'x'.repeat(201)]) {
    await assert.rejects(
      economy.credit('u1', 1_000, { idempotencyKey: key }),
      (err) => err.code === 'INVALID_IDEMPOTENCY_KEY',
      `key ${String(key)} should be rejected`,
    );
  }

  await assert.rejects(
    economy.claimReward('u1', 'yearly', 1_000, { idempotencyKey: 'bad-period-key' }),
    (err) => err.code === 'INVALID_PERIOD',
  );
  await assert.rejects(
    economy.move('u1', 'wallet', 'wallet', 1, { idempotencyKey: 'same-field' }),
    (err) => err.code === 'INVALID_FIELD',
  );
  await assert.rejects(
    economy.move('u1', 'wallet', 'vault', 1, { idempotencyKey: 'bad-field' }),
    (err) => err.code === 'INVALID_FIELD',
  );

  assert.equal(await economy.getWallet('u1'), 1_000);
  assert.equal(await Transaction.countDocuments({ userId: 'u1' }), 1);
});

test('leaderboard orders by total and economy stats sum balances', async () => {
  await makeUser('u1', 'Low');
  await makeUser('u2', 'Mid');
  await makeUser('u3', 'High');
  await economy.credit('u1', 100_000, { idempotencyKey: 'u1' });
  await economy.credit('u2', 200_000, { idempotencyKey: 'u2' });
  await economy.credit('u3', 300_000, { idempotencyKey: 'u3' });
  await economy.move('u3', 'wallet', 'bank', 50_000, { idempotencyKey: 'u3-move' });

  const board = await economy.getLeaderboard(2);
  assert.deepEqual(board.map((u) => u.userId), ['u3', 'u2']);

  const stats = await economy.getEconomyStats();
  assert.equal(stats.users, 3);
  assert.equal(stats.walletMinor, 100_000 + 200_000 + 250_000);
  assert.equal(stats.bankMinor, 50_000);
  assert.equal(stats.totalMinor, 600_000);
});

test('formatMinor emits the required compact units', () => {
  assert.equal(economy.formatMinor(0), '0');
  assert.equal(economy.formatMinor(100), '1');
  assert.equal(economy.formatMinor(99_999), '999.99');
  assert.equal(economy.formatMinor(999_999), '10k');
  assert.equal(economy.formatMinor(1_000_000), '10k');
  assert.equal(economy.formatMinor(50_000_000), '500k');
  assert.equal(economy.formatMinor(100_000_000), '1m');
  assert.equal(economy.formatMinor(500_000_000_000), '5b');
  assert.equal(economy.formatMinor(200_000_000_000_000), '2t');
  assert.equal(economy.formatMinor(-1_000_000), '-10k');
});

test('periodKey uses UTC and Monday-start weeks', () => {
  const wednesday = new Date('2027-01-06T12:00:00.000Z');
  assert.equal(economy.periodKey('daily', wednesday), '2027-01-06');
  assert.equal(economy.periodKey('weekly', wednesday), '2027-01-04');
  assert.equal(economy.periodKey('monthly', wednesday), '2027-01');
  assert.throws(() => economy.periodKey('yearly', wednesday), (err) => err.code === 'INVALID_PERIOD');
});