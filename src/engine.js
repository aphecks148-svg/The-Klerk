'use strict';
const fs = require('fs');
const path = require('path');
const { parseCommand } = require('./core/router');
const { Cooldowns } = require('./core/cooldown');
const permissions = require('./core/permissions');
const helpers = require('./core/helpers');
const { createServices } = require('./services');
const pokemon = require('./services/pokemon');

/**
 * The dispatcher: event -> prefix -> command -> permission -> cooldown ->
 * command.execute(ctx). Everything between "a message arrived" and "the
 * command ran" lives here once, so command files stay tiny (parse args,
 * call one service, format the reply).
 *
 * handleEvent is api-agnostic: pass any object with sendMessage and it can
 * be unit-tested with a mock (see test/dispatch.test.js).
 */
function createEngine({ config = {}, registry, store, services, cooldowns } = {}) {
  if (!registry || !registry.byName) throw new Error('createEngine: registry {byName,list} required');
  if (!store) throw new Error('createEngine: store required');
  const svc = services || createServices({ config });
  if (config && !config.tuning && svc.raw && svc.raw.economy && svc.raw.economy.DEFAULT_TUNING) {
    config.tuning = { ...svc.raw.economy.DEFAULT_TUNING };
  }
  const cd = cooldowns || new Cooldowns();
  const adminCache = new Map(); // threadID -> {admins:Set, expires}

  async function isGroupAdmin(api, event, senderID) {
    if (!event || !event.isGroup || !api || typeof api.getThreadInfo !== 'function') return false;
    const tid = String(event.threadID);
    const hit = adminCache.get(tid);
    if (!hit || Date.now() > hit.expires) {
      try {
        const info = await api.getThreadInfo(tid);
        const admins = new Set(((info && info.adminIDs) || []).map((a) => String(a.id != null ? a.id : a)));
        adminCache.set(tid, { admins, expires: Date.now() + 60000 });
      } catch {
        return false;
      }
    }
    return adminCache.get(tid).admins.has(String(senderID));
  }

  const engine = {
    config, registry, store, svc, services: svc, cooldowns: cd,
    botID: config.botID || null,
    startedAt: Date.now(),

    async handleEvent(event, { api } = {}) {
      if (!event || typeof event.body !== 'string' || !event.body) return false;
      if (event.type && event.type !== 'message' && event.type !== 'message_reply') return false;
      if (event.isSelf) return false;
      const senderID = event.senderID != null ? String(event.senderID) : null;
      if (!senderID || (engine.botID && senderID === String(engine.botID))) return false;

      // Globally blocked users cannot run any command.
      if (store.isBlocked && store.isBlocked(senderID)) {
        await reply('⛔ You are blocked from using this bot.');
        return true;
      }

      const threadID = event.threadID != null ? String(event.threadID) : senderID;
      const group = store.getGroup(threadID);
      const user = store.getUser(senderID, event.senderName || 'User');
      const prefix = group.settings.prefix || config.prefix || '!';
      const io = helpers.makeIo(api, event);
      const reply = io.reply;

      // Auto-spawn a pokemon every 15 minutes in chats where enabled
      // (requires at least one manual !pokespawn to start the cycle)
      if (group.settings.pokemonAutoSpawn !== false && !group.pokemonSpawn) {
        const lastSpawn = group.pokemonLastSpawnAt || 0;
        if (lastSpawn > 0 && Date.now() - lastSpawn > pokemon.SPAWN_INTERVAL_MIN * 60000) {
          pokemon.spawnPokemon(group, Math.random, Date.now());
        }
      }

      const parsed = parseCommand(event.body, prefix);

      // Non-command message: check for a pokemon catch attempt
      if (!parsed) {
        const spawn = group.pokemonSpawn;
        if (spawn && spawn.active && Date.now() < spawn.expiresAt) {
          const guess = String(event.body).trim();
          const result = pokemon.tryCatch(group, user, guess, Math.random, Date.now());
          if (result.error) {
            await reply(`❓ ${result.error}`);
            return true;
          }
          if (result.caught) {
            await reply(`🎯 You caught ${result.emoji} ${result.name} (${result.rarity})! CP ${result.cp}.`);
          } else {
            await reply(`😞 ${result.error}`);
          }
          return true;
        }
        return false;
      }

      const cmd = engine.registry.byName.get(parsed.name);
      if (!cmd) {
        await reply(`Unknown command "${prefix}${parsed.name}". Try ${prefix}help`);
        return true;
      }
      if (group.banned && group.banned[senderID]) {
        await reply('⛔ You are banned from using commands in this chat.');
        return true;
      }
      const rank = permissions.rankOf({
        senderID,
        ownerIds: config.ownerIds || [],
        isGroupAdmin: await isGroupAdmin(api, event, senderID),
      });
      if (group.settings.maintenance && rank < permissions.LEVEL.owner) {
        await reply('🛠️ This chat is in maintenance mode — commands are paused except for the bot owner.');
        return true;
      }
      if ((group.disabled || []).includes(cmd.name)) {
        await reply(`"${prefix}${cmd.name}" is disabled in this chat.`);
        return true;
      }
      if (!permissions.can(cmd.permission, rank)) {
        await reply(`⛔ ${prefix}${cmd.name} is for ${permissions.LABEL[permissions.requiredLevel(cmd.permission)]} only.`);
        return true;
      }
      if (cmd.cooldown > 0) {
        const key = `${cmd.name}:${senderID}`;
        const waitMs = cd.remainingMs(key);
        if (waitMs > 0) {
          await reply(`⏳ ${prefix}${cmd.name} — wait ${Math.ceil(waitMs / 1000)}s.`);
          return true;
        }
        cd.set(key, cmd.cooldown);
      }

      const ctx = {
        api, event, config, store, svc, services: svc,
        registry, engine,
        args: parsed.args, rawArgs: parsed.rawArgs,
        command: parsed.name, prefix,
        user, group, senderID, threadID,
        reply, send: io.send, react: io.react, replyAttachment: io.replyAttachment,
        targetID: () => helpers.targetID(event, parsed.args),
        targetName: (fallback) => helpers.targetName(event, fallback),
      };

      try {
        await cmd.execute(ctx);
      } catch (err) {
        console.error(`[engine] ${prefix}${cmd.name} failed for ${senderID}:`, err);
        await reply(`⚠️ ${err && err.message ? err.message : 'Something went wrong.'}`);
      } finally {
        if (typeof store.saveSoon === 'function') store.saveSoon();
      }
      return true;
    },
  };
  return engine;
}

function loadAppState(config = {}) {
  if (config.appstate && String(config.appstate).trim()) {
    const parsed = JSON.parse(String(config.appstate));
    if (!Array.isArray(parsed)) throw new Error('APPSTATE must be a JSON array of cookies.');
    return parsed;
  }
  const p = path.resolve(config.appstatePath || './appstate.json');
  if (!fs.existsSync(p)) {
    throw new Error(`No APPSTATE set and no appstate file at ${p}. Copy .env.example to .env or add appstate.json (see README).`);
  }
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

/**
 * Real Messenger wiring (not used in tests). ws3-fca 3.5.2 shape, verified
 * against iKON: login({appState}, options, cb), events from the emitter
 * api.listenMqtt() returns, messages of type message/message_reply.
 */
function connectMessenger(config, engine, { onLogin } = {}) {
  return new Promise((resolve, reject) => {
    let fcaLogin;
    try { ({ login: fcaLogin } = require('ws3-fca')); } catch (err) {
      reject(new Error(`ws3-fca not installed: ${err.message} — run npm install`));
      return;
    }
    let appState;
    try { appState = loadAppState(config); } catch (err) { reject(err); return; }

    const options = {
      listenEvents: false,
      listenTyping: false,
      autoMarkRead: false,
      autoMarkDelivery: false,
      updatePresence: false,
      selfListen: false,
      online: false,
      logLevel: 'silent',
      forceLogin: false,
      autoReconnect: true,
    };

    fcaLogin({ appState }, options, (err, api) => {
      if (err || !api) {
        reject(new Error(`Login failed: ${(err && err.message) || 'no api returned'} — check your APPSTATE.`));
        return;
      }
      try { engine.botID = api.getCurrentUserID ? String(api.getCurrentUserID()) : engine.botID; } catch { /* optional */ }
      if (onLogin) onLogin(api);
      const emitter = api.listenMqtt();
      const onEvent = (event) => {
        engine.handleEvent(event, { api }).catch((e) => console.error('[engine] unhandled:', e && e.message));
      };
      if (emitter && typeof emitter.on === 'function') {
        emitter.on('message', onEvent);
        emitter.on('message_reply', onEvent);
        emitter.on('error', (e) => console.error('[mqtt] error:', e && e.message));
      }
      resolve(api);
    });
  });
}

module.exports = { createEngine, connectMessenger, loadAppState };
