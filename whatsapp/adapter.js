'use strict';

/**
 * Normalize a Baileys message into a transport-neutral event.
 *
 * Gameplay must never see Baileys key names, JIDs, or message envelopes. The
 * adapter is the only place that knows WhatsApp-specific shapes.
 */

const MEDIA_FIELDS = [
  'imageMessage',
  'videoMessage',
  'audioMessage',
  'documentMessage',
  'stickerMessage',
];

const MEDIA_LABEL = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  documentMessage: 'document',
  stickerMessage: 'sticker',
};

/** Remove envelope wrappers (ephemeral/view-once) without looping forever. */
function unwrapMessage(message) {
  let current = message || {};
  const seen = new Set();
  let guard = 0;
  while (guard < 5 && current) {
    const nested =
      current.ephemeralMessage?.message ||
      current.viewOnceMessage?.message ||
      current.disappearingMessage?.message;
    if (!nested || seen.has(nested)) break;
    seen.add(nested);
    current = nested;
    guard += 1;
  }
  return current;
}

function firstText(message) {
  if (!message) return '';
  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.message?.conversation ||
    message.message?.extendedTextMessage?.text ||
    ''
  );
}

function findMediaMessage(message) {
  const msg = unwrapMessage(message);
  for (const field of MEDIA_FIELDS) {
    if (msg[field]) return { field, data: msg[field] };
  }
  if (msg.message) {
    // One more unwrap for envelopes nested inside a media wrapper.
    return findMediaMessage(msg.message);
  }
  return null;
}

function collectAttachments(message) {
  const msg = unwrapMessage(message);
  const attachments = [];
  for (const field of MEDIA_FIELDS) {
    const data = msg[field];
    if (!data) continue;
    attachments.push({
      type: MEDIA_LABEL[field],
      mimeType: data.mimetype || null,
      fileName: data.fileName || null,
      caption: data.caption || null,
      durationSeconds: data.durationSeconds != null ? Number(data.durationSeconds) : null,
      width: data.width != null ? Number(data.width) : null,
      height: data.height != null ? Number(data.height) : null,
    });
  }
  return attachments;
}

function quotedMessageId(message) {
  const msg = unwrapMessage(message);
  const context = msg.extendedTextMessage?.context || {};
  const quoted = context.quotedMessage || msg.quotedMessage;
  return quoted?.key?.id || null;
}

/**
 * @param {object} msg Baileys message record (the element of messages.upsert).
 * @returns {object} neutral event
 */
function normalizeBaileysMessage(msg) {
  const key = msg?.key || {};
  const rawMessage = msg?.message || {};
  const message = unwrapMessage(rawMessage);
  const media = findMediaMessage(rawMessage);
  const body = firstText(message);

  let type = 'text';
  if (media) type = media.field.replace(/Message$/, '');
  else if (msg?.protocolMessage) type = 'protocol';
  else if (msg?.reaction) type = 'reaction';
  else if (!body && !media) type = 'unknown';

  const remoteJid = key.remoteJid || null;
  const participant = key.participant || remoteJid;

  return {
    id: key.id || null,
    chat: remoteJid,
    sender: key.fromMe ? null : participant,
    fromMe: Boolean(key.fromMe),
    isGroup: remoteJid ? (remoteJid.endsWith('@g.us') || remoteJid.endsWith('@broadcast')) : false,
    body,
    type,
    media: attachmentsFrom(message, media),
    replyTo: quotedMessageId(rawMessage),
    hasMedia: Boolean(media),
    timestamp: Number(msg?.messageTimestamp) || 0,
    raw: msg,
  };
}

function attachmentsFrom(message, media) {
  if (!media) return collectAttachments(message);
  const msg = unwrapMessage(message);
  const attachment = {
    type: media.field.replace(/Message$/, ''),
    mimeType: media.data.mimetype || null,
    fileName: media.data.fileName || null,
    caption: media.data.caption || null,
    durationSeconds: media.data.durationSeconds != null ? Number(media.data.durationSeconds) : null,
    width: media.data.width != null ? Number(media.data.width) : null,
    height: media.data.height != null ? Number(media.data.height) : null,
  };
  return [attachment];
}

/** True when the event is a plain text message that command dispatch may handle. */
function isTextMessage(event) {
  return Boolean(event && event.type === 'text' && typeof event.body === 'string' && event.body.length > 0);
}

module.exports = {
  normalizeBaileysMessage,
  isTextMessage,
  findMediaMessage,
  collectAttachments,
  unwrapMessage,
  MEDIA_FIELDS,
};
