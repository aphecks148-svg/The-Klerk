'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createConnection } = require('../whatsapp/connection');
const { EventEmitter } = require('node:events');

function fakeSocket() {
  const socket = new EventEmitter();
  socket.ev = socket;
  socket.endCalls = [];
  socket.sendMessage = async () => ({ messageID: 'out' });
  socket.end = async (reason) => {
    socket.endCalls.push(reason);
  };
  return socket;
}

test('connection forwards normalized messages and lifecycle events', async () => {
  const socket = fakeSocket();
  const messages = [];
  const statuses = [];
  const connection = await createConnection({
    authStateLoader: async () => ({ state: {}, saveCreds: async () => {} }),
    socketFactory: () => socket,
    logger: { info() {}, warn() {}, error() {} },
    onMessage: async (event) => messages.push(event),
    onConnection: (status) => statuses.push(status),
    reconnectBaseMs: 100000,
  });

  socket.emit('connection.update', { connection: 'open' });
  socket.emit('messages.upsert', {
    type: 'notify',
    messages: [{
      key: { id: 'm1', remoteJid: 'u@s.whatsapp.net', fromMe: false },
      message: { conversation: 'hello transport' },
      messageTimestamp: 1,
    }],
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(messages.length, 1);
  assert.equal(messages[0].body, 'hello transport');
  assert.ok(statuses.some((s) => s.status === 'online'));

  await connection.stop();
  assert.deepEqual(socket.endCalls, ['bye']);
  assert.ok(statuses.some((s) => s.status === 'stopped'));
});

test('close schedules a reconnect but stop prevents it', async () => {
  const socket = fakeSocket();
  const statuses = [];
  const connection = await createConnection({
    authStateLoader: async () => ({ state: {}, saveCreds: async () => {} }),
    socketFactory: () => socket,
    logger: { info() {}, warn() {}, error() {} },
    onMessage: async () => {},
    onConnection: (status) => statuses.push(status),
    reconnectBaseMs: 100000,
  });

  socket.emit('connection.update', { connection: 'close', reason: 500 });
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(statuses.some((s) => s.status === 'closed'));

  await connection.stop();
  assert.ok(statuses.some((s) => s.status === 'stopped'));
});
