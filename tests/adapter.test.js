'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeBaileysMessage,
  isTextMessage,
} = require('../whatsapp/adapter');

test('normalizes a plain text message', () => {
  const event = normalizeBaileysMessage({
    key: { id: '3EB0', remoteJid: '1234567890@s.whatsapp.net', fromMe: false },
    message: { conversation: 'hello bot' },
    messageTimestamp: 1700000000,
  });

  assert.equal(event.id, '3EB0');
  assert.equal(event.chat, '1234567890@s.whatsapp.net');
  assert.equal(event.sender, '1234567890@s.whatsapp.net');
  assert.equal(event.fromMe, false);
  assert.equal(event.isGroup, false);
  assert.equal(event.body, 'hello bot');
  assert.equal(event.type, 'text');
  assert.equal(event.replyTo, null);
  assert.equal(event.hasMedia, false);
  assert.equal(event.timestamp, 1700000000);
  assert.equal(isTextMessage(event), true);
});

test('normalizes extended text and a quoted reply', () => {
  const event = normalizeBaileysMessage({
    key: { id: '3EB1', remoteJid: '1234567890@s.whatsapp.net', fromMe: false },
    message: {
      extendedTextMessage: {
        text: 'reply please',
        context: { quotedMessage: { key: { id: 'QUOTED' } } },
      },
    },
    messageTimestamp: 1700000001,
  });

  assert.equal(event.body, 'reply please');
  assert.equal(event.type, 'text');
  assert.equal(event.replyTo, 'QUOTED');
});

test('normalizes group messages and strips the sender for fromMe', () => {
  const event = normalizeBaileysMessage({
    key: { id: '3EB2', remoteJid: '1234567890@g.us', participant: '9876543210@s.whatsapp.net', fromMe: false },
    message: { conversation: 'group hello' },
    messageTimestamp: 1700000002,
  });

  assert.equal(event.isGroup, true);
  assert.equal(event.sender, '9876543210@s.whatsapp.net');
  assert.equal(event.chat, '1234567890@g.us');

  const mine = normalizeBaileysMessage({
    key: { id: '3EB3', remoteJid: '1234567890@g.us', participant: '9876543210@s.whatsapp.net', fromMe: true },
    message: { conversation: 'my message' },
  });
  assert.equal(mine.fromMe, true);
  assert.equal(mine.sender, null);
});

test('recognizes media, empty text, and nested envelopes', () => {
  const media = normalizeBaileysMessage({
    key: { id: '3EB4', remoteJid: '1234567890@s.whatsapp.net', fromMe: false },
    message: { imageMessage: { mimetype: 'image/jpeg', fileName: 'photo.jpg', width: 10, height: 20 } },
  });
  assert.equal(media.type, 'image');
  assert.equal(media.hasMedia, true);
  assert.equal(media.body, '');
  assert.equal(media.media.length, 1);
  assert.equal(media.media[0].fileName, 'photo.jpg');
  assert.equal(isTextMessage(media), false);

  const ephemeral = normalizeBaileysMessage({
    key: { id: '3EB5', remoteJid: '1234567890@s.whatsapp.net', fromMe: false },
    message: { ephemeralMessage: { message: { conversation: 'secret' } } },
  });
  assert.equal(ephemeral.body, 'secret');
  assert.equal(ephemeral.type, 'text');
});
