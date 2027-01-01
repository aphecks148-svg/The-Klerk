'use strict';

const { createRouter, parseCommandText } = require('./router');

/**
 * Transport-neutral gateway between WhatsApp events and the command registry.
 * It adds only envelope details (sender/chat/message id) and a send callback;
 * gameplay and routing live in core/router.js.
 */
function createGateway(options = {}) {
  const {
    registry,
    cooldowns,
    ownerIds = [],
    adminIds = [],
    moderatorIds = [],
    logger = null,
    send,
  } = options;

  if (!registry || typeof registry.resolve !== 'function') {
    throw new TypeError('Gateway requires a command registry');
  }
  if (!cooldowns || typeof cooldowns.remaining !== 'function' || typeof cooldowns.start !== 'function') {
    throw new TypeError('Gateway requires a cooldown store');
  }
  if (typeof send !== 'function') throw new TypeError('Gateway requires a send(chatId, text) function');

  const router = createRouter({
    registry,
    cooldowns,
    ownerIds,
    adminIds,
    moderatorIds,
    logger,
  });

  async function handleEvent(event = {}) {
    if (!event || event.fromMe) return { handled: false, reason: 'from_me' };
    const text = typeof event.body === 'string' ? event.body : '';
    if (!parseCommandText(text)) return { handled: false, reason: 'not_command' };

    return router.handle({
      text,
      senderId: event.sender || null,
      chatId: event.chat,
      isGroup: Boolean(event.isGroup),
      messageId: event.id,
      reply: async (replyText) => {
        await send(event.chat, replyText);
      },
    });
  }

  return { handleEvent, router };
}

module.exports = { createGateway };