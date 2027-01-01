'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { attachEvents } = require('../whatsapp/events');
const { EventEmitter } = require('node:events');

test('attaches upsert, connection, and creds handlers and can detach', async () => {
  const socket = new EventEmitter();
  socket.ev = socket;
  const seen = [];
  const statuses = [];
  const detach = attachEvents(socket, {
    onMessage: async (event) => seen.push(event),
    onConnection: (status) => statuses.push(status),
    onCreds: () => statuses.push({ status: 'creds' }),
  });

  socket.emit('messages.upsert', {
    type: 'notify',
    messages: [{
      key: { id: '1', remoteJid: 'u@s.whatsapp.net', fromMe: false },
      message: { conversation: 'hi' },
      messageTimestamp: 1,
    }],
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(seen.length, 1);
  assert.equal(seen[0].body, 'hi');

  socket.emit('connection.update', { connection: 'open' });
  socket.emit('creds.update', {});
  assert.deepEqual(statuses.map((s) => s.status), ['open', 'creds']);

  detach();
  socket.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { id: '2', remoteJid: 'u@s.whatsapp.net', fromMe: false }, message: { conversation: 'later' } }],
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(seen.length, 1);
});

test('ignores history appends and own messages', async () => {
  const socket = new EventEmitter();
  socket.ev = socket;
  const seen = [];
  attachEvents(socket, { onMessage: async (event) => seen.push(event) });

  socket.emit('messages.upsert', {
    type: 'append',
    messages: [{ key: { id: 'a', remoteJid: 'u@s.whatsapp.net', fromMe: false }, message: { conversation: 'old' } }],
  });
  socket.emit('messages.upsert', {
    type: 'notify',
    messages: [{ key: { id: 'b', remoteJid: 'u@s.whatsapp.net', fromMe: true }, message: { conversation: 'mine' } }],
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(seen.length, 0);
});
