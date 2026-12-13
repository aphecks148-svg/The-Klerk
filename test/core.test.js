'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { parseCommand } = require('../src/core/router');
const { Cooldowns } = require('../src/core/cooldown');
const permissions = require('../src/core/permissions');
const { parseAmount, targetID } = require('../src/core/helpers');
const { loadCommands } = require('../src/core/loader');

test('parseCommand extracts name, args and rawArgs', () => {
  assert.deepEqual(parseCommand('!bank deposit 500', '!'), {
    name: 'bank', args: ['deposit', '500'], rawArgs: 'deposit 500',
  });
  assert.equal(parseCommand('hello', '!'), null);
  assert.equal(parseCommand('!', '!'), null);
  assert.equal(parseCommand(42, '!'), null);
  assert.deepEqual(parseCommand('?PING', '?'), { name: 'ping', args: [], rawArgs: '' });
});

test('cooldowns expire based on the injected clock', () => {
  let now = 10000;
  const cd = new Cooldowns(() => now);
  cd.set('ping:u1', 5);
  assert.equal(cd.remainingMs('ping:u1'), 5000);
  now += 4999;
  assert.ok(cd.remainingMs('ping:u1') > 0);
  now += 1;
  assert.equal(cd.remainingMs('ping:u1'), 0);
  assert.equal(cd.remainingMs('ping:u2'), 0);
});

test('permission ranks: owner > groupAdmin > everyone', () => {
  const owner = permissions.rankOf({ senderID: 'o1', ownerIds: ['o1'] });
  const admin = permissions.rankOf({ senderID: 'a1', isGroupAdmin: true });
  const user = permissions.rankOf({ senderID: 'u1' });
  assert.ok(owner > admin && admin > user);
  assert.equal(permissions.can('owner', owner), true);
  assert.equal(permissions.can('owner', admin), false);
  assert.equal(permissions.can('groupAdmin', admin), true);
  assert.equal(permissions.can('all', user), true);
  assert.equal(permissions.can('groupAdmin', user), false);
});

test('parseAmount handles k/m suffixes', () => {
  assert.equal(parseAmount('500'), 500);
  assert.equal(parseAmount('1k'), 1000);
  assert.equal(parseAmount('2.5m'), 2500000);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount(undefined), null);
});

test('targetID prefers tags, then replies, then bare ids', () => {
  assert.equal(targetID({ senderID: 'me', mentions: { u2: 'Alice' } }, []), 'u2');
  assert.equal(targetID({ senderID: 'me', messageReply: { senderID: 'u3' } }, []), 'u3');
  assert.equal(targetID({ senderID: 'me' }, ['123456789']), '123456789');
  assert.equal(targetID({ senderID: 'me' }, ['hello']), null);
});

test('loader registers every domain with no duplicate triggers', () => {
  const { byName, list } = loadCommands(path.join(__dirname, '..', 'commands'));
  assert.ok(list.length >= 60, `expected 60+ commands, got ${list.length}`);
  const categories = new Set(list.map((c) => c.category));
  for (const cat of ['Economy', 'Pets', 'GTA', 'Games', 'Admin', 'AI', 'RPG', 'Social', 'Farming', 'Gathering', 'System']) {
    assert.ok(categories.has(cat), `missing category ${cat}`);
  }
  assert.ok(byName.size > list.length, 'aliases were registered');
  for (const c of list) {
    assert.equal(byName.get(c.name), c);
    for (const a of c.aliases) assert.equal(byName.get(a), c);
  }
});
