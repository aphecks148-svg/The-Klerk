'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const MoneyTransfer = require('../models/MoneyTransfer');
const economy = require('../services/economyService');
const playerService = require('../services/playerService');

let replset;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all([User.init(), Transaction.init(), MoneyTransfer.init()]);
});

after(async () => {
  await mongoose.disconnect();
  if (replset) await replset.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Transaction.deleteMany({}), MoneyTransfer.deleteMany({})]);
});

async function makeUser(userId) {
  return playerService.ensurePlayer(userId, 'Player');
}

async function seed(userId, minor, key) {
  await economy.credit(userId, minor, { idempotencyKey: key });
}

test('player-to-player transfer moves wallet money and writes two ledger rows', async () => {
  await makeUser('payer');
  await makeUser('receiver');
  await seed('payer', 1_000_000, 'seed-payer');
  await seed('receiver', 100_000, 'seed-receiver');
  await economy.move('payer', 'wallet', 'bank', 50_000, { idempotencyKey: 'payer-bank' });

  const result = await economy.transferTo('payer', 'receiver', 250_000, {
    idempotencyKey: 'xfer-1',
    action: 'pay',
  });

  assert.equal(result.ok, true);
  assert.equal(result.idempotent, false);
  assert.equal(result.fromBalanceAfter, 700_000);
  assert.equal(result.toBalanceAfter, 350_000);
  assert.equal(await economy.getWallet('payer'), 700_000);
  assert.equal(await economy.getBank('payer'), 50_000);
  assert.equal(await economy.getWallet('receiver'), 350_000);

  assert.equal(await MoneyTransfer.countDocuments({ _id: 'xfer-1' }), 1);
  const transfer = await MoneyTransfer.findById('xfer-1').lean();
  assert.equal(transfer.fromUserId, 'payer');
  assert.equal(transfer.toUserId, 'receiver');
  assert.equal(transfer.amountMinor, 250_000);
  assert.equal(transfer.fromBalanceAfter, 700_000);
  assert.equal(transfer.toBalanceAfter, 350_000);

  const rows = await Transaction.find({ action: 'pay' }).sort({ _id: 1 }).lean();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].userId, 'payer');
  assert.equal(rows[0].kind, 'debit');
  assert.equal(rows[0].amount, -250_000);
  assert.equal(rows[0].balanceAfter, 700_000);
  assert.equal(rows[0].counterparty, 'receiver');
  assert.equal(rows[0].idempotencyKey, 'xfer-1:out');
  assert.equal(rows[1].userId, 'receiver');
  assert.equal(rows[1].kind, 'credit');
  assert.equal(rows[1].amount, 250_000);
  assert.equal(rows[1].balanceAfter, 350_000);
  assert.equal(rows[1].counterparty, 'payer');
  assert.equal(rows[1].idempotencyKey, 'xfer-1:in');
});

test('duplicate player transfer with the same key pays once', async () => {
  await makeUser('payer2');
  await makeUser('receiver2');
  await seed('payer2', 500_000, 'seed-payer2');

  const first = await economy.transferTo('payer2', 'receiver2', 120_000, { idempotencyKey: 'xfer-dup' });
  const duplicate = await economy.transferTo('payer2', 'receiver2', 120_000, { idempotencyKey: 'xfer-dup' });

  assert.equal(first.idempotent, false);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.idempotent, true);
  assert.equal(duplicate.fromBalanceAfter, 380_000);
  assert.equal(await economy.getWallet('payer2'), 380_000);
  assert.equal(await economy.getWallet('receiver2'), 120_000);
  assert.equal(await MoneyTransfer.countDocuments({ _id: 'xfer-dup' }), 1);
  assert.equal(await Transaction.countDocuments({ action: 'transfer' }), 2);
});

test('concurrent duplicate player transfer pays exactly once', async () => {
  await makeUser('payer3');
  await makeUser('receiver3');
  await seed('payer3', 900_000, 'seed-payer3');

  const results = await Promise.all([
    economy.transferTo('payer3', 'receiver3', 300_000, { idempotencyKey: 'xfer-race' }),
    economy.transferTo('payer3', 'receiver3', 300_000, { idempotencyKey: 'xfer-race' }),
  ]);

  assert.equal(results.every((result) => result.ok), true);
  assert.equal(results.filter((result) => result.idempotent === false).length, 1);
  assert.equal(await economy.getWallet('payer3'), 600_000);
  assert.equal(await economy.getWallet('receiver3'), 300_000);
  assert.equal(await MoneyTransfer.countDocuments({ _id: 'xfer-race' }), 1);
  assert.equal(await Transaction.countDocuments({ action: 'transfer' }), 2);
});

test('insufficient player funds leaves balances, ledger, and transfer record untouched', async () => {
  await makeUser('payer4');
  await makeUser('receiver4');
  await seed('payer4', 10_000, 'seed-payer4');

  await assert.rejects(
    economy.transferTo('payer4', 'receiver4', 20_000, { idempotencyKey: 'xfer-poor' }),
    (err) => err.code === 'INSUFFICIENT_FUNDS',
  );

  assert.equal(await economy.getWallet('payer4'), 10_000);
  assert.equal(await economy.getWallet('receiver4'), 0);
  assert.equal(await MoneyTransfer.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'transfer' }), 0);
});

test('unknown sender or recipient and same-player transfers write nothing', async () => {
  await makeUser('payer5');
  await makeUser('receiver5');
  await seed('payer5', 100_000, 'seed-payer5');

  await assert.rejects(
    economy.transferTo('ghost', 'receiver5', 1_000, { idempotencyKey: 'xfer-nosender' }),
    (err) => err.code === 'USER_NOT_FOUND',
  );
  await assert.rejects(
    economy.transferTo('payer5', 'ghost', 1_000, { idempotencyKey: 'xfer-norecipient' }),
    (err) => err.code === 'USER_NOT_FOUND',
  );
  await assert.rejects(
    economy.transferTo('payer5', 'payer5', 1_000, { idempotencyKey: 'xfer-self' }),
    (err) => err.code === 'SAME_USER',
  );

  assert.equal(await economy.getWallet('payer5'), 100_000);
  assert.equal(await MoneyTransfer.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'transfer' }), 0);
});

test('invalid transfer amounts, keys, and users write nothing', async () => {
  await makeUser('payer6');
  await makeUser('receiver6');
  await seed('payer6', 100_000, 'seed-payer6');

  for (const amount of [0, -1, 1.5, NaN, Infinity, 1e20]) {
    await assert.rejects(
      economy.transferTo('payer6', 'receiver6', amount, { idempotencyKey: 'bad-amount' }),
      (err) => err.code === 'INVALID_AMOUNT',
    );
  }
  for (const key of ['', '   ', 42, 'x'.repeat(201)]) {
    await assert.rejects(
      economy.transferTo('payer6', 'receiver6', 1_000, { idempotencyKey: key }),
      (err) => err.code === 'INVALID_IDEMPOTENCY_KEY',
    );
  }
  await assert.rejects(
    economy.transferTo('', 'receiver6', 1_000, { idempotencyKey: 'bad-user' }),
    (err) => err.code === 'INVALID_USER',
  );

  assert.equal(await economy.getWallet('payer6'), 100_000);
  assert.equal(await economy.getWallet('receiver6'), 0);
  assert.equal(await MoneyTransfer.countDocuments({}), 0);
  assert.equal(await Transaction.countDocuments({ action: 'transfer' }), 0);
});