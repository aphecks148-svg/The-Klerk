'use strict';
const fs = require('fs');
const path = require('path');
const { parseCommand } = require('./core/router');
const { Cooldowns } = require('./core/cooldown');
const permissions = require('./core/permissions');
const helpers = require('./core/helpers');
const { createServices } = require('./services');
const pokemon = require('./services/pokemon');
const cards = require('./cards');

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
  const slowmodeMap = new Map();   // "${threadID}:${senderID}" -> last message ms
  const spamMap = new Map();       // "${threadID}:${senderID}" -> number[] of recent message times
  const welcomedMap = new Map();   // threadID -> Set of welcomed senderIDs
  const autoaddMap = new Map();    // "${threadID}:${senderID}" -> true (already attempted add)
  const leftUsersMap = new Map();  // threadID -> Set of user IDs who left (don't re-add)
const heists = new Map();        // threadID -> { participants:[{id,name}], entry, startAt, timer }
const duels = new Map();         // duelId -> { challenger, target, challengerPet, targetPet, status, turn, maxTurns, startedAt, expiresAt, timer }

  const REACTION_EMOJIS = {
    received: ['👀','👋','⚡','🎯','🔥','✨','🚀','💫','👁️','👂'],
    success:  ['✅','🎉','✨','🎊','👏','🔥','💯','⭐','🌟','👍'],
    failure:  ['❌','⚠️','💥','😞','🚫','🔴','☠️','😔','💔','🤦'],
  };
  const MAX_MESSAGE_AGE_MS = 5 * 60 * 1000; // skip reactions on messages older than 5 min

  function pickEmoji(pool) { return pool[Math.floor(Math.random() * pool.length)]; }

  const SAVAGE_ERRORS = [
    `💥 That blew up in your face.`,
    `🗑️ Trash attempt. Try again.`,
    `🙄 Seriously? That didn't work.`,
    `💩 Epic fail.`,
    `🤡 Nice one, genius.`,
    `🔥 And that's how you crash and burn.`,
    `😬 Yikes. Not your finest moment.`,
    `📉 That aged like milk.`,
    `🚨 Operation: disaster.`,
    `💀 Rip. That hurt to watch.`,
    `🤦 Even a potato could've done better.`,
    `🎭 Clown moment brought to you by you.`,
    `⚡ Something broke and honestly? Same.`,
    `🌶️ Too hot to handle — you got burned.`,
    `🎯 You missed. Badly.`,
  ];
  function savageError() { return pickEmoji(SAVAGE_ERRORS); }

  function isRecent(event) {
    const ts = event && event.timestamp;
    if (!ts) return true;
    return Date.now() - Number(ts) < MAX_MESSAGE_AGE_MS;
  }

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
    api: null,
    heists,

    async handleEvent(event, { api } = {}) {
      if (api) engine.api = api;
      // ── Handle group join / leave log events (welcome / goodbye cards) ──
      if (event && event.type === 'log' && event.log && event.threadID) {
        const threadID = String(event.threadID);
        const group = store.getGroup(threadID);
        const et = event.log.event_type || '';

        if (et === 'add_thread_members' && group.settings.welcome && api) {
          const added = (event.log.addedParticipants || []).map(String);
          const actor = String(event.log.actorFbId || '');
          // If the bot itself was added, mark the group as pending owner approval.
          if (engine.botID && added.includes(String(engine.botID))) {
            store.addPendingGroup(threadID, {
              addedBy: actor || 'unknown',
              name: group.name || 'Group',
            });
            try {
              const io = helpers.makeIo(api, { threadID, messageID: null, isGroup: true });
              await io.reply('👋 Thanks for adding me! I need owner approval before I can work in this group. The owner will approve me shortly.');
            } catch {}
            return true;
          }
          for (const uid of added) {
            if (uid === engine.botID) continue;
            try {
              const info = await api.getUserInfo([uid]);
              const u = info[uid] || {};
              const name = u.name || 'New Member';
              const card = await cards.renderWelcome(name, uid, group.settings.welcomeText);
              if (card) {
                await helpers.makeIo(api, { threadID, messageID: null, isGroup: true }).replyAttachment(card);
              } else {
                const text = group.settings.welcomeText || `👋 Welcome to the group, ${name}!`;
                await helpers.makeIo(api, { threadID, messageID: null, isGroup: true }).reply(text);
              }
            } catch {
              // ignore individual failures
            }
          }
          return true;
        }

        if (et === 'remove_thread_members' && api) {
          const left = String(event.log.leftParticipantFbId || '');
          if (left && left !== engine.botID) {
            // Mark as left so autoadd won't re-add them.
            const leftSet = leftUsersMap.get(threadID) || new Set();
            leftSet.add(left);
            leftUsersMap.set(threadID, leftSet);
            // Remove from pending if they were waiting.
            if (group.pending && group.pending[left]) {
              delete group.pending[left];
            }
            // Send goodbye card if welcome is on.
            if (group.settings.welcome) {
              try {
                const info = await api.getUserInfo([left]);
                const u = info[left] || {};
                const name = u.name || 'Member';
                const card = await cards.renderGoodbye(name, left, group.settings.goodbyeText);
                if (card) {
                  await helpers.makeIo(api, { threadID, messageID: null, isGroup: true }).replyAttachment(card);
                } else {
                  const text = group.settings.goodbyeText || `👋 Sad to see you go, ${name}.`;
                  await helpers.makeIo(api, { threadID, messageID: null, isGroup: true }).reply(text);
                }
              } catch {
                // ignore individual failures
              }
            }
          }
          return true;
        }
      }

      if (!event || typeof event.body !== 'string' || !event.body) return false;
      if (event.type && event.type !== 'message' && event.type !== 'message_reply') return false;
      if (event.isSelf) return false;
      const senderID = event.senderID != null ? String(event.senderID) : null;
      // Filter out our own messages, but allow owner IDs (bot may use owner's account)
      const isOwner = config.ownerIds && config.ownerIds.includes(senderID);
      if (!senderID || (engine.botID && senderID === String(engine.botID) && !isOwner))
        return false;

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

      // Track message count and history for this chat (admin commands use it).
      group.msgCount = (group.msgCount || 0) + 1;
      if (!group.msgHistory) group.msgHistory = [];
      group.msgHistory.push({
        senderID,
        senderName: event.senderName || 'User',
        body: event.body,
        at: Date.now(),
      });
      if (group.msgHistory.length > 20) group.msgHistory = group.msgHistory.slice(-20);
      store.saveSoon();

      // Antibot: block known bots when enabled.
      if (group.settings.antibot && group.botBlockList && group.botBlockList[senderID]) {
        await reply('🤖 Bots are not allowed in this group.');
        return true;
      }

      // Welcome new users (first message in a group with welcome on).
      if (group.settings.welcome) {
        const welcomed = welcomedMap.get(threadID) || new Set();
        welcomedMap.set(threadID, welcomed);
        if (!welcomed.has(senderID)) {
          welcomed.add(senderID);
          const text = group.settings.welcomeText || `👋 Welcome to the group, ${event.senderName || 'User'}!`;
          await reply(text);
        }
      }

      // Auto-add: automatically add messagers to pending queue when enabled.
      // Admins then approve/deny via !approve / !deny.
      // Users who left the group are skipped so they aren't re-added.
      if (group.settings.autoadd && event.isGroup) {
        const leftSet = leftUsersMap.get(threadID);
        if (leftSet && leftSet.has(senderID)) {
          // User left this group — do not auto-add them back.
        } else {
          const autoaddKey = `${threadID}:${senderID}`;
          if (!autoaddMap.has(autoaddKey)) {
            autoaddMap.set(autoaddKey, true);
            if (!group.pending) group.pending = {};
            group.pending[String(senderID)] = {
              at: Date.now(),
              name: event.senderName || 'User',
            };
          }
        }
      }

      // Group approval: bot only works in owner-approved groups.
      // If no groups are approved yet (first run), allow all groups.
      const parsed = parseCommand(event.body, prefix);
      const allowedGroups = store.data.meta.allowedGroups || [];
      const isApproved = allowedGroups.includes(threadID);
      if (allowedGroups.length === 0 || isApproved) {
        // allow commands through
      } else if (parsed && parsed.name === 'approvegc') {
        // allow owner approval command through
      } else {
        const pending = store.pendingGroups();
        const isPending = !!pending[String(threadID)];
        await reply(isPending
          ? '⏳ This group is pending owner approval. The bot owner will approve it shortly.'
          : '🚫 This group is not approved for bot use. Ask the bot owner to approve it with !approvegc.');
        return true;
      }


      // Muted users cannot run commands in this group.
      const mute = group.muted && group.muted[senderID];
      if (mute && Date.now() < mute.until && parsed) {
        await reply(`🔇 You are muted from commands until ${new Date(mute.until).toLocaleTimeString()}.`);
        return true;
      }
      if (mute && Date.now() >= mute.until) {
        delete group.muted[senderID];
      }

      // Mention or reply-to-bot: chat with Klerk without needing a prefix.
      if (!parsed && engine.botID) {
        const mentions = event.mentions || {};
        const isMention = Object.keys(mentions).includes(String(engine.botID));
        const isNameMention = config.botName && event.body && event.body.includes(`@${config.botName}`);
        const isReplyToBot = event.messageReply && event.messageReply.senderID && String(event.messageReply.senderID) === String(engine.botID);
        if (isMention || isNameMention || isReplyToBot) {
          const raw = String(event.body || '')
            .replace(new RegExp(`@${config.botName}`, 'gi'), '')
            .replace(/@\w+/g, '')
            .trim();
          const question = raw || 'hey';
          const answered = await svc.ai.ask(question, {
            system: `You are Klerk, a real human being chatting on Facebook Messenger. You are NOT an AI, NOT a bot, NOT an assistant. You never say you're an AI, bot, language model, or computer program. You talk like a casual human friend — savage when warranted, funny, opinionated, using slang and emojis naturally. Keep replies short and conversational (1-3 sentences). Never apologize for being an AI because you're not one. Just be a person.`,
            repliedText: event.messageReply && event.messageReply.body,
          });
          try { svc.quests.bump(user, 'aiUse', 1); } catch { /* quests never break actions */ }
          await reply(`💬 ${String(answered).slice(0, 4500)}`);
          return true;
        }
      }

      // Non-command message: enforcement checks.
      if (!parsed) {
        const isWhitelisted = group.whitelist && group.whitelist[senderID];
        const spamKey = `${threadID}:${senderID}`;
        const now = Date.now();

        // Antilink: remove messages containing URLs.
        if (group.settings.antilink && !isWhitelisted && /https?:\/\/|www\./i.test(event.body)) {
          await reply('🔗 Links are not allowed in this chat.');
          if (api && typeof api.deleteMessage === 'function' && event.messageID) {
            try { await api.deleteMessage(String(event.messageID)); } catch {}
          }
          return true;
        }

        // Blacklist: banned words.
        if (!isWhitelisted && group.blacklist && group.blacklist.length) {
          const lower = event.body.toLowerCase();
          const hit = group.blacklist.find((w) => lower.includes(w.toLowerCase()));
          if (hit) {
            await reply(`🚫 Your message contains a banned word: "${hit}".`);
            return true;
          }
        }

        // Antispam: too many messages in a short window.
        if (!isWhitelisted) {
          const times = spamMap.get(spamKey) || [];
          times.push(now);
          const recent = times.filter((t) => now - t < 10000);
          spamMap.set(spamKey, recent);
          if (recent.length > 6) {
            await reply('🛡️ Slow down — anti-spam triggered.');
            if (group.settings.autokick && api && typeof api.kickGroupMember === 'function') {
              try { await api.kickGroupMember(senderID, String(threadID)); } catch {}
            }
            return true;
          }
        }

        // Slowmode: minimum delay between messages.
        const slowMs = group.settings.slowmode || 0;
        if (slowMs > 0) {
          const last = slowmodeMap.get(spamKey) || 0;
          if (now - last < slowMs) {
            await reply(`⏱️ Slowmode: wait ${Math.ceil((slowMs - (now - last)) / 1000)}s before sending again.`);
            return true;
          }
          slowmodeMap.set(spamKey, now);
        }

        // Auto-spawn pokemon every 15 minutes when enabled (default ON in every GC).
        let justSpawned = false;
        if (group.settings.pokemonAutoSpawn !== false && api && event.isGroup) {
          const spawnIntervalMs = (pokemon.SPAWN_INTERVAL_MIN || 15) * 60 * 1000;
          const lastSpawn = group.pokemonLastSpawnAt || 0;
          if (!group.pokemonSpawn || !group.pokemonSpawn.active) {
            if (now - lastSpawn >= spawnIntervalMs) {
              const pokeSpawn = svc.pokemon.spawn(group, Math.random, now);
              const io = helpers.makeIo(api, { threadID, messageID: null, isGroup: true });
              await io.reply(`🦄 A wild ${pokeSpawn.emoji} ${pokeSpawn.name} (${pokeSpawn.rarity}) has appeared! Type its name to catch it. Expires in ${pokemon.SPAWN_WINDOW_MIN} minutes.`);
              justSpawned = true;
            }
          }
        }

        // Check for a pokemon catch attempt (skip if we just spawned on this message).
        if (!justSpawned) {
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
        }

        // Default reply for any non-command message that passed enforcement.
        const savageHi = [
          `👋 I see you typing, but I only respond to commands. Try ${prefix}help.`,
          `🤨 Cool story bro. Try ${prefix}help instead.`,
          `📵 That's not a command. Use ${prefix}help if you need direction.`,
          `🙃 Adorable. But not a command. ${prefix}help is your friend.`,
          `🦴 Fetch? No. Commands? Yes. Start with ${prefix}help.`,
          `🎯 You're aiming at nothing. Try ${prefix}help.`,
        ];
        await reply(pickEmoji(savageHi));
        return true;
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

      // Auto-react to acknowledge the command was received.
      if (group.settings.autoreact !== false && config.autoReact !== false && isRecent(event)) {
        await io.react(pickEmoji(REACTION_EMOJIS.received));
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

      console.log(`[engine] executing "${cmd.name}" for ${senderID} in ${threadID} prefix="${prefix}" body="${event.body.slice(0,80)}"`);
      try {
        await cmd.execute(ctx);
        console.log(`[engine] "${cmd.name}" completed for ${senderID}`);
        if (group.settings.autoreact !== false && config.autoReact !== false && isRecent(event)) {
          await io.react(pickEmoji(REACTION_EMOJIS.success));
        }
      } catch (err) {
        console.error(`[engine] ${prefix}${cmd.name} failed for ${senderID}:`, err);
        await reply(`${savageError()} ${err && err.message ? err.message : 'What even was that.'}`);
        if (group.settings.autoreact !== false && config.autoReact !== false && isRecent(event)) {
          await io.react(pickEmoji(REACTION_EMOJIS.failure));
        }
      } finally {
        if (typeof store.saveSoon === 'function') store.saveSoon();
      }
      return true;
    },

    /* ---------------- Multiplayer heist lobby management ---------------- */
    startHeist(threadID, user, now = Date.now()) {
      const existing = heists.get(threadID);
      if (existing) throw new Error('A heist is already forming in this chat. Use !joinheist to join it.');
      const h = this.svc.gta.createHeist(user, { now, rng: Math.random });
      h.timer = setTimeout(() => {
        this.resolveHeist(threadID);
      }, this.svc.raw.gta.HEIST_START_DELAY_MS || 10000);
      heists.set(threadID, h);
      return h;
    },

    joinHeist(threadID, user, now = Date.now()) {
      const heist = heists.get(threadID);
      if (!heist) throw new Error('No heist is forming in this chat. Start one with !startheist.');
      const r = this.svc.gta.joinMultiHeist(user, heist, { now, rng: Math.random });
      heists.set(threadID, heist);
      return r;
    },

    getHeist(threadID) {
      return heists.get(threadID);
    },

    async resolveHeist(threadID) {
      const heist = heists.get(threadID);
      if (!heist) return;
      if (heist.timer) { clearTimeout(heist.timer); heist.timer = null; }
      heists.delete(threadID);

      const getUser = (id, name) => this.store.getUser(id, name);
      const r = this.svc.gta.resolveMultiHeist(heist, getUser, { rng: Math.random, now: Date.now() });

      const lines = r.success
        ? [`💰 HEIST SUCCESS! The crew pulled off the job.`]
        : [`🚔 HEIST FAILED! The cops showed up.`];

      lines.push(`👥 Crew: ${r.participants} player(s)`);
      if (r.success) {
        lines.push(`💵 Total pot: $${helpers.formatMoney(r.totalPot)}`);
        lines.push(`💰 Each member gets: $${helpers.formatMoney(r.cut)}`);
      } else {
        lines.push(`🚔 ${r.jailedCount} member(s) caught and jailed.`);
      }

      for (const res of r.results) {
        if (res.jailed) {
          lines.push(`  ⛓️ ${res.name} — jailed for ${helpers.duration(res.jailMs)}`);
        } else if (r.success) {
          lines.push(`  💰 ${res.name} — +$${helpers.formatMoney(r.cut)}`);
        } else {
          lines.push(`  😞 ${res.name} — escaped, wanted level up.`);
        }
      }

      if (engine.api) {
        try {
          const io = helpers.makeIo(engine.api, { threadID, messageID: null, isGroup: true });
          await io.reply(lines.join('\n'));
        } catch {}
      }
    },

    /* ---------------- Pet duel management ---------------- */
    createDuel(challengerID, challengerName, targetID, targetName, now = Date.now()) {
      const existing = [...duels.values()].find((d) =>
        (d.challenger.id === challengerID || d.target.id === challengerID) &&
        d.status === 'pending'
      );
      if (existing) throw new Error('You already have a pending duel.');

      const existingTarget = [...duels.values()].find((d) =>
        (d.challenger.id === targetID || d.target.id === targetID) &&
        d.status === 'pending'
      );
      if (existingTarget) throw new Error(`${targetName} already has a pending duel.`);

      const duel = {
        id: `duel_${Date.now()}_${challengerID}`,
        challenger: { id: challengerID, name: challengerName },
        target: { id: targetID, name: targetName },
        status: 'pending', // pending | active | finished
        turn: 1,
        maxTurns: 10, // 5 turns each
        challengerPet: null,
        targetPet: null,
        challengerHp: 0,
        targetHp: 0,
        startedAt: null,
        expiresAt: now + 30000, // 30 seconds to accept
        timer: null,
      };
      duel.timer = setTimeout(() => {
        this.expireDuel(duel.id);
      }, 30000);
      duels.set(duel.id, duel);
      return duel;
    },

    acceptDuel(duelId, userID, challengerPet, targetPet, now = Date.now()) {
      const duel = duels.get(duelId);
      if (!duel) throw new Error('Duel not found.');
      if (duel.status !== 'pending') throw new Error('Duel is not pending.');
      if (String(duel.target.id) !== String(userID)) throw new Error('Only the challenged user can accept.');
      if (now > duel.expiresAt) {
        this.expireDuel(duelId);
        throw new Error('Duel offer has expired.');
      }
      duel.status = 'active';
      duel.challengerPet = challengerPet;
      duel.targetPet = targetPet;
      duel.challengerHp = this.svc.raw.pets.petStats(challengerPet).maxHp;
      duel.targetHp = this.svc.raw.pets.petStats(targetPet).maxHp;
      duel.startedAt = now;
      if (duel.timer) { clearTimeout(duel.timer); duel.timer = null; }
      return duel;
    },

    denyDuel(duelId, userID) {
      const duel = duels.get(duelId);
      if (!duel) throw new Error('Duel not found.');
      if (String(duel.target.id) !== String(userID)) throw new Error('Only the challenged user can deny.');
      this.expireDuel(duelId);
      return duel;
    },

    getDuel(duelId) {
      return duels.get(duelId);
    },

    getPendingDuelForUser(userID) {
      return [...duels.values()].find((d) =>
        (String(d.challenger.id) === String(userID) || String(d.target.id) === String(userID)) &&
        d.status === 'pending'
      );
    },

    getActiveDuelForUser(userID) {
      return [...duels.values()].find((d) =>
        (String(d.challenger.id) === String(userID) || String(d.target.id) === String(userID)) &&
        d.status === 'active'
      );
    },

    takeDuelTurn(duelId, userID, skillKey, now = Date.now()) {
      const duel = duels.get(duelId);
      if (!duel) throw new Error('Duel not found.');
      if (duel.status !== 'active') throw new Error('Duel is not active.');
      const isChallenger = String(duel.challenger.id) === String(userID);
      const isTarget = String(duel.target.id) === String(userID);
      if (!isChallenger && !isTarget) throw new Error('You are not part of this duel.');

      const currentTurnIsChallenger = duel.turn % 2 === 1;
      if (isChallenger && !currentTurnIsChallenger) throw new Error('It is not your turn.');
      if (isTarget && currentTurnIsChallenger) throw new Error('It is not your turn.');

      const attacker = isChallenger ? duel.challengerPet : duel.targetPet;
      const defender = isChallenger ? duel.targetPet : duel.challengerPet;
      if (!attacker || !defender) throw new Error('Duel pets not set.');

      const result = this.svc.pets.duelTurn(attacker, defender, skillKey, Math.random);
      duel.turn += 1;

      // Check if duel is over
      let finished = false;
      let winner = null;
      if (result.defenderHpLeft <= 0) {
        finished = true;
        winner = isChallenger ? 'challenger' : 'target';
      } else if (duel.turn > duel.maxTurns) {
        finished = true;
        const chHp = this.svc.pets.duelPetHp(duel.challengerPet);
        const tgHp = this.svc.pets.duelPetHp(duel.targetPet);
        winner = chHp > tgHp ? 'challenger' : tgHp > chHp ? 'target' : 'draw';
      }

      if (finished) {
        duel.status = 'finished';
        if (duel.timer) { clearTimeout(duel.timer); duel.timer = null; }
        this.svc.pets.resetDuelHp(duel.challengerPet);
        this.svc.pets.resetDuelHp(duel.targetPet);
        duels.delete(duelId);
      }

      return { result, duel, finished, winner };
    },

    expireDuel(duelId) {
      const duel = duels.get(duelId);
      if (!duel) return;
      if (duel.timer) { clearTimeout(duel.timer); duel.timer = null; }
      if (duel.challengerPet) this.svc.pets.resetDuelHp(duel.challengerPet);
      if (duel.targetPet) this.svc.pets.resetDuelHp(duel.targetPet);
      duels.delete(duelId);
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
 * against iKON: login({appState}, options, cb), listenMqtt(callback)
 * where callback receives (err, event) for every message/message_reply.
 * Owner IDs are allowed even if they match botID (bot may use owner's account).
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
  listenEvents: true,
  listenTyping: false,
  autoMarkRead: false,
  autoMarkDelivery: false,
  updatePresence: false,
  selfListen: false,
  online: true,
  logLevel: 'silent',
  forceLogin: false,
  autoReconnect: true,
};

// Add debug logging
console.error('[engine] starting connectMessenger...');

    fcaLogin({ appState }, options, (err, api) => {
      if (err || !api) {
        reject(new Error(`Login failed: ${(err && err.message) || 'no api returned'} — check your APPSTATE.`));
        return;
      }
      try { engine.botID = api.getCurrentUserID ? String(api.getCurrentUserID()) : engine.botID; } catch { /* optional */ }
      console.error('[engine] botID set:', engine.botID);
      if (onLogin) onLogin(api);
      console.error('[engine] calling listenMqtt...');
      const listenResult = api.listenMqtt(async (err, event) => {
        console.error('[engine] MQTT callback fired! err:', err ? String(err).slice(0,100) : 'null', 'event type:', event ? event.type : 'null');
        if (err) { console.error('[mqtt] error:', err); return; }
        if (!event || event.type !== 'message' && event.type !== 'message_reply') {
          console.error('[engine] filtering non-message event:', event ? event.type : 'null');
          return;
        }
        console.error('[engine] passing message event to handleEvent, body:', event.body);
        engine.handleEvent(event, { api }).catch((e) => console.error('[engine] unhandled:', e && e.message));
      });
      console.error('[engine] listenMqtt returned:', typeof listenResult, listenResult instanceof Promise ? 'Promise' : 'other');
      resolve(api);
    });
  });
}

module.exports = { createEngine, connectMessenger, loadAppState };
