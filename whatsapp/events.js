'use strict';

const { normalizeBaileysMessage } = require('./adapter');

/**
 * Wire Baileys events into neutral handlers. This module is the boundary:
 * gameplay never receives a Baileys event object.
 */
function attachEvents(socket, handlers = {}, logger) {
  if (!socket || !socket.ev || typeof socket.ev.on !== 'function') {
    throw new Error('attachEvents requires a Baileys-like socket with an event emitter');
  }

  const onUpsert = async (payload) => {
    // 'append' is history/rewrite traffic; live messages are 'notify'.
    if (payload && payload.type && payload.type !== 'notify') return;
    const messages = Array.isArray(payload && payload.messages) ? payload.messages : [];
    for (const raw of messages) {
      const event = normalizeBaileysMessage(raw);
      if (event.fromMe) continue;
      if (!event.body && !event.hasMedia) continue;
      try {
        if (handlers.onMessage) await handlers.onMessage(event);
      } catch (err) {
        logger?.error('onMessage failed', { id: event.id, error: err && err.message });
      }
    }
  };

  const onUpdate = async (payload) => {
    // Kept for future status/ack handling. Ignored in Stage 1.
    if (!Array.isArray(payload)) return;
    for (const update of payload) {
      if (update?.update?.status === 448) {
        // Notification receipts are not commands; ignore them.
      }
    }
  };

  const onConnection = (update) => {
    if (!update) return;
    // Normalize the transport event at this boundary. connection.js handles
    // both this shape and a raw Baileys update for direct-use safety.
    if (update.connection || update.status) {
      handlers.onConnection({
        status: update.connection || update.status,
        reason: update.reason,
        qr: update.qr,
      });
    }
    if (update.qr && handlers.onQr) handlers.onQr(update.qr);
  };

  const onCreds = () => {
    if (handlers.onCreds) handlers.onCreds();
  };

  socket.ev.on('messages.upsert', onUpsert);
  socket.ev.on('messages.update', onUpdate);
  socket.ev.on('connection.update', onConnection);
  socket.ev.on('creds.update', onCreds);

  return function detach() {
    socket.ev.off('messages.upsert', onUpsert);
    socket.ev.off('messages.update', onUpdate);
    socket.ev.off('connection.update', onConnection);
    socket.ev.off('creds.update', onCreds);
  };
}

module.exports = { attachEvents };
