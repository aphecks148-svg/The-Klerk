'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sendText, sendReaction } = require('../whatsapp/messages');
const { buildChoiceText, sendChoice, MAX_OPTIONS } = require('../whatsapp/interactive');

function fakeSocket() {
  const calls = [];
  return {
    calls,
    async sendMessage(chat, content, options) {
      calls.push({ chat, content, options });
      return { messageID: 'out' };
    },
    async loadMessage(id, chat) {
      return { key: { id, remoteJid: chat }, message: { conversation: 'quoted' } };
    },
  };
}

test('sendText sends unquoted text by default', async () => {
  const sock = fakeSocket();
  await sendText(sock, 'chat', 'hello');
  assert.deepEqual(sock.calls[0].content, { text: 'hello' });
  assert.equal(sock.calls[0].options.quoted, undefined);
});

test('sendText quotes the replied-to message when possible', async () => {
  const sock = fakeSocket();
  await sendText(sock, 'chat', 'hello', { replyTo: 'IN' });
  assert.deepEqual(sock.calls[0].options.quoted, {
    key: { id: 'IN', remoteJid: 'chat' },
    message: { conversation: 'quoted' },
  });
});

test('sendReaction builds a WhatsApp reaction payload', async () => {
  const sock = fakeSocket();
  await sendReaction(sock, 'chat', 'IN', '✅');
  assert.deepEqual(sock.calls[0].content, {
    react: { text: '✅', key: { remoteJid: 'chat', id: 'IN', fromMe: false } },
  });
});

test('buildChoiceText numbers options and includes a footer', () => {
  const text = buildChoiceText({
    title: 'Pick a lane',
    options: ['Farm', 'Hunt', 'Mine'],
    footer: 'Reply with a number.',
  });
  assert.match(text, /Pick a lane/);
  assert.match(text, /1\. Farm/);
  assert.match(text, /2\. Hunt/);
  assert.match(text, /3\. Mine/);
  assert.match(text, /Reply with a number\./);
});

test('buildChoiceText caps long lists', () => {
  const options = Array.from({ length: MAX_OPTIONS + 5 }, (_, i) => `Item ${i + 1}`);
  const text = buildChoiceText({ title: 'List', options });
  assert.match(text, new RegExp(`${MAX_OPTIONS}\\. Item ${MAX_OPTIONS}`));
  assert.match(text, /more \(narrow the search\)/);
});

test('sendChoice falls back to a numbered text menu', async () => {
  const sock = fakeSocket();
  await sendChoice(sock, 'chat', { title: 'Choose', options: ['A', 'B'], replyTo: 'IN' });
  assert.equal(sock.calls.length, 1);
  assert.match(sock.calls[0].content.text, /1\. A/);
  assert.match(sock.calls[0].content.text, /2\. B/);
  assert.ok(sock.calls[0].options.quoted);
});
