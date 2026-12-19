'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadCommands } = require('../src/core/loader');
const { Store } = require('../src/core/store');
const { createServices } = require('../src/services');
const { createEngine } = require('../src/engine');

function setup() {
  const registry = loadCommands(path.join(__dirname, '..', 'commands'));
  const store = new Store(':memory:');
  const config = { botName: 'The Klerk', prefix: '!', ownerIds: ['owner1'] };
  const services = createServices({ config, rng: () => 0.5 });
  const engine = createEngine({ config, registry, store, services });
  const sent = [];
  const api = {
    sendMessage(body, threadID) {
      sent.push(typeof body === 'string' ? body : (body && body.body) || '[attachment]');
      return Promise.resolve({ messageID: 'sent1' });
    },
    setMessageReaction() { return Promise.resolve(true); },
    // u1 is a group admin in every test chat
    getThreadInfo: async () => ({ adminIDs: [{ id: 'u1' }] }),
  };
  const event = (body, senderID = 'u1', extra = {}) => ({
    type: 'message', body, senderID, threadID: 't1', messageID: 'm1',
    senderName: 'Tester', isGroup: true, ...extra,
  });
  const last = () => sent[sent.length - 1] || '';
  return { engine, api, event, sent, last, store };
}

test('end-to-end dispatch with a mock Messenger api', async () => {
  const { engine, api, event, last } = setup();

  // plain chat is ignored
  assert.equal(await engine.handleEvent(event('just chatting'), { api }), false);

  // ping + cooldown
  assert.equal(await engine.handleEvent(event('!ping'), { api }), true);
  assert.match(last(), /Pong/);
  await engine.handleEvent(event('!ping'), { api });
  assert.match(last(), /wait \d+s/);

  // unknown command hints at help
  await engine.handleEvent(event('!nope'), { api });
  assert.match(last(), /Unknown command/);

  // economy loop through the shared user
  await engine.handleEvent(event('!daily'), { api });
  assert.match(last(), /Daily claimed/);
  await engine.handleEvent(event('!daily'), { api });
  // The 3s command cooldown fires first; the once-per-day service gate
  // itself is covered in services.test.js.
  assert.match(last(), /wait \d+s|already claimed/);

  // pets loop
  await engine.handleEvent(event('!adopt cat Felix'), { api });
  assert.match(last(), /adopted Felix/);
  await engine.handleEvent(event('!feed'), { api });
  assert.match(last(), /ate happily/);

  // help lists the domains
  await engine.handleEvent(event('!help'), { api });
  assert.match(last(), /Economy/);
  assert.match(last(), /GTA/);
  assert.match(last(), /RPG/);

  // gathering + selling loop
  await engine.handleEvent(event('!fish'), { api });
  assert.match(last(), /You reeled in/);
  await engine.handleEvent(event('!inventory'), { api });
  assert.match(last(), /Inventory/);

  // owner gate: regular group admin cannot toggle maintenance, owner can
  await engine.handleEvent(event('!maintenance on', 'u1'), { api });
  assert.match(last(), /bot owner.*only|⛔/);
  await engine.handleEvent(event('!maintenance on', 'owner1'), { api });
  assert.match(last(), /Maintenance ON/);
  await engine.handleEvent(event('!ping', 'u2'), { api });
  assert.match(last(), /maintenance mode/);
  await engine.handleEvent(event('!maintenance off', 'owner1'), { api });
  assert.match(last(), /Maintenance OFF/);

  // group-admin ban flow (u1 is admin per the mock)
  await engine.handleEvent(event('!ban @Bad', 'u1', {
    mentions: { u9: 'Bad Guy' }, senderName: 'Tester',
  }), { api });
  assert.match(last(), /banned/);
  await engine.handleEvent(event('!ping', 'u9'), { api });
  assert.match(last(), /banned/);
  await engine.handleEvent(event('!unban 999999999', 'u1'), { api });
  // (unbanning a numeric id that differs is a no-op but must not crash)
  assert.match(last(), /Ban lifted/);

  // profile renders text even without canvas installed
  await engine.handleEvent(event('!profile'), { api });
  assert.match(last(), /Lv\.\d/);

  // pair: tag someone to create a love bond
  await engine.handleEvent(event('!pair @u2', 'u1', {
    mentions: { u2: 'Partner2' }, senderName: 'Tester1',
  }), { api });
  assert.match(last(), /❤️/);
  assert.match(last(), /Tester1/);
  assert.match(last(), /Partner2/);

  // unpair removes the bond
  await engine.handleEvent(event('!unpair'), { api });
  assert.match(last(), /no longer paired/);
});
