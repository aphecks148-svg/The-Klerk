'use strict';

const { ensurePermission, resolveRole: resolveRoleDefault, idSet } = require('./permissions');

function parseCommandText(text) {
  if (typeof text !== 'string') return null;
  const match = text.trim().match(/^(!|\/)\s*([a-z0-9][a-z0-9_-]*)\s*([\s\S]*)$/i);
  if (!match) return null;
  return { prefix: match[1], name: match[2].toLowerCase(), argString: match[3].trim() };
}

/**
 * Route a normalized WhatsApp text message to a registered command.
 * The router enforces permissions, per-sender cooldowns, argument passthrough,
 * and user-facing error handling. Gameplay handlers stay free of transport code.
 */
function createRouter(options = {}) {
  const {
    registry,
    cooldowns,
    ownerIds = [],
    adminIds = [],
    moderatorIds = [],
    resolveRole: customResolver,
    logger = null,
  } = options;

  if (!registry || typeof registry.resolve !== 'function') {
    throw new TypeError('Router requires a command registry');
  }
  if (!cooldowns || typeof cooldowns.remaining !== 'function' || typeof cooldowns.start !== 'function') {
    throw new TypeError('Router requires a cooldown store');
  }

  const owner = idSet(ownerIds);
  const admin = idSet(adminIds);
  const moderator = idSet(moderatorIds);
  const resolveRole = customResolver || ((input) => resolveRoleDefault({
    userId: input.senderId,
    ownerIds: owner,
    adminIds: admin,
    moderatorIds: moderator,
  }));

  async function safeReply(target, text) {
    try {
      if (typeof target === 'function') await target(text);
      else if (typeof options.reply === 'function') await options.reply(text);
    } catch (err) {
      if (logger) logger.warn('reply failed', { error: err && err.message });
    }
  }

  async function handle(input = {}) {
    const parsed = parseCommandText(input.text);
    if (!parsed) return { handled: false, reason: 'not_command' };

    const command = registry.resolve(parsed.name);
    if (!command) {
      await safeReply(input.reply, `Unknown command: ${parsed.name}. Try !help`);
      return { handled: true, known: false };
    }

    const role = resolveRole(input);
    try {
      ensurePermission(role, command.permission);
    } catch (err) {
      await safeReply(input.reply, 'You do not have permission to use that command.');
      return { handled: true, denied: true, command: command.name, role };
    }

    const cooldownKey = `${input.senderId || 'anonymous'}:${command.name}`;
    const remaining = cooldowns.remaining(cooldownKey);
    if (remaining > 0) {
      const seconds = Math.max(1, Math.ceil(remaining / 1000));
      await safeReply(input.reply, `Slow down. Try again in ${seconds}s.`);
      return { handled: true, cooledDown: true, command: command.name, remaining };
    }

    const args = parsed.argString ? parsed.argString.split(/\s+/).filter(Boolean) : [];
    const context = {
      message: input,
      text: input.text,
      command,
      args,
      senderId: input.senderId,
      chatId: input.chatId,
      isGroup: Boolean(input.isGroup),
      messageId: input.messageId,
      reply: input.reply,
      role,
      logger,
      registry,
      raw: input,
    };

    try {
      const result = await command.handler(context);
      cooldowns.start(cooldownKey, command.cooldownMs);
      return { handled: true, command: command.name, result };
    } catch (err) {
      if (logger) {
        logger.error('command handler failed', {
          command: command.name,
          error: err && err.message,
          senderId: input.senderId,
        });
      }
      await safeReply(input.reply, err && err.message ? err.message : 'Something went wrong running that command.');
      return { handled: true, error: err, command: command.name };
    }
  }

  return { handle, parseCommandText };
}

module.exports = { createRouter, parseCommandText };