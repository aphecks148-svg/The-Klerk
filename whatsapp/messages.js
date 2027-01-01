'use strict';

const { withErrorBoundary } = require('../core/errorHandler');

/**
 * Send plain text. When a reply target is supplied, the adapter loads the
 * quoted message; if that lookup fails the text is still sent unquoted rather
 * than silently dropping the command response.
 */
async function sendText(sock, chat, text, { replyTo = null, quoted = null } = {}) {
  if (!sock || !chat || typeof text !== 'string') return null;
  const delay = 1000 + Math.floor(Math.random() * 1000);
  await new Promise((resolve) => setTimeout(resolve, delay));
  const options = {};
  if (quoted) options.quoted = quoted;
  else if (replyTo && typeof sock.loadMessage === 'function') {
    try {
      options.quoted = await sock.loadMessage(replyTo, chat);
    } catch {
      // Unquoted fallback is intentional.
    }
  }
  return sock.sendMessage(chat, { text }, options);
}

async function reply(sock, event, text) {
  if (!event || !event.chat) return null;
  return sendText(sock, event.chat, text, { replyTo: event.replyTo || null });
}

async function sendReaction(sock, chat, messageId, emoji) {
  if (!sock || !chat || !messageId || !emoji) return null;
  return sock.sendMessage(chat, {
    react: { text: emoji, key: { remoteJid: chat, id: messageId, fromMe: false } },
  });
}

/**
 * Wrap a handler so a transport error is logged and turned into a safe no-op.
 * The command layer may add its own boundaries; this protects the event loop.
 */
function guarded(onMessage, logger) {
  return async (event) => {
    try {
      return await onMessage(event);
    } catch (err) {
      if (logger) logger.error('WhatsApp message handler failed', { chat: event?.chat || null, error: err.message });
      return null;
    }
  };
}

module.exports = { sendText, reply, sendReaction, guarded, withErrorBoundary };
