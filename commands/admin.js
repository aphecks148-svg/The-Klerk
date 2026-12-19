'use strict';
const { formatMoney, moneyOf, duration } = require('../src/core/helpers');
const { defaultUser } = require('../src/core/store');
const cards = require('../src/cards');

/** "10m" -> 600000 ms, "5s" -> 5000, "1h" -> 3600000, null if invalid. */
function parseDuration(str) {
  const m = String(str || '').trim().match(/^(\d+)\s*([smhd])$/);
  if (!m) return null;
  const v = Number(m[1]);
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2]];
  return v * mult;
}

function formatBanDate(ts, user) {
  const s = (user && user.settings) || {};
  const d = new Date(Number(ts) || Date.now());
  try {
    return d.toLocaleString(s.language || 'en-US', { timeZone: s.timezone || 'UTC' });
  } catch {
    return d.toLocaleDateString(s.language || 'en-US');
  }
}

function logModAction(group, actorID, actorName, targetID, targetName, action) {
  if (!group.modLog) group.modLog = [];
  group.modLog.unshift({ actor: actorID, actorName, target: targetID || '', targetName: targetName || '', action, at: Date.now() });
  if (group.modLog.length > 100) group.modLog.length = 100;
}
function isOwner(ctx, uid) {
  return (ctx.config.ownerIds || []).map(String).includes(String(uid));
}

function resolveCommand(ctx, nameOrAlias) {
  const cmd = ctx.registry.byName.get(String(nameOrAlias || '').toLowerCase().replace(ctx.prefix, ''));
  return cmd || null;
}

module.exports = [
  {
    name: 'setprefix', aliases: ['prefix'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Change this chat\'s command prefix', usage: 'setprefix <symbol|default>',
    async execute(ctx) {
      const val = String(ctx.args[0] || '').trim();
      if (!val) throw new Error(`Usage: ${ctx.prefix}setprefix <symbol> e.g. ${ctx.prefix}setprefix ? — or "default" to reset.`);
      if (val === 'default') {
        ctx.group.settings.prefix = null;
        logModAction(ctx.group, ctx.senderID, ctx.user.name, null, 'setprefix', 'setprefix');
        await ctx.reply(`Prefix reset to the bot default "${ctx.config.prefix}".`);
        return;
      }
      if (val.length > 3 || /\s/.test(val)) throw new Error('Prefix must be 1-3 characters with no spaces.');
      ctx.group.settings.prefix = val;
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, 'setprefix', 'setprefix');
      await ctx.reply(`Prefix changed to "${val}" for this chat. Try: ${val}ping`);
    },
  },
  {
    name: 'maintenance', aliases: ['maint'], category: 'Admin', permission: 'owner',
    description: 'Pause/resume commands in this chat (owner only)', usage: 'maintenance <on|off>',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}maintenance on|off (currently ${ctx.group.settings.maintenance ? 'ON' : 'OFF'})`);
      ctx.group.settings.maintenance = v === 'on';
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, 'maintenance', 'maintenance');
      await ctx.reply(v === 'on' ? '🛠️ Maintenance ON for this chat (only the bot owner can run commands).' : '✅ Maintenance OFF — commands resumed.');
    },
  },
  {
    name: 'disable', aliases: ['disablecmd'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Disable a command in this chat', usage: 'disable <command>',
    async execute(ctx) {
      const cmd = resolveCommand(ctx, ctx.args[0]);
      if (!cmd) throw new Error(`Unknown command "${ctx.args[0]}".`);
      if (!ctx.group.disabled.includes(cmd.name)) ctx.group.disabled.push(cmd.name);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, cmd.name, 'disable');
      await ctx.reply(`🚫 ${ctx.prefix}${cmd.name} disabled in this chat.`);
    },
  },
  {
    name: 'enable', aliases: ['enablecmd'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Re-enable a command in this chat', usage: 'enable <command>',
    async execute(ctx) {
      const cmd = resolveCommand(ctx, ctx.args[0]);
      if (!cmd) throw new Error(`Unknown command "${ctx.args[0]}".`);
      ctx.group.disabled = ctx.group.disabled.filter((n) => n !== cmd.name);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, cmd.name, 'enable');
      await ctx.reply(`✅ ${ctx.prefix}${cmd.name} enabled in this chat.`);
    },
  },
  {
    name: 'ban', aliases: ['banuser'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Ban a user from using commands in this chat', usage: 'ban @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag who to ban (or reply to them): ${ctx.prefix}ban @tag`);
      if (String(targetID) === ctx.senderID) throw new Error("You can't ban yourself.");
      if (isOwner(ctx, targetID)) throw new Error('The bot owner cannot be banned.');
      if (!ctx.group.banned) ctx.group.banned = {};
      ctx.group.banned[targetID] = { name: ctx.targetName('them'), since: Date.now() };
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'ban');
      const target = { id: targetID, name: ctx.targetName('them') };
      const img = await cards.renderAdminAction(target, 'ban', `⛔ ${target.name} is banned from commands in this chat.\n🕒 Since ${formatBanDate(Date.now(), ctx.user)}`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `⛔ ${target.name} is banned from commands in this chat.`);
      } else {
        await ctx.reply(`⛔ ${target.name} is banned from commands in this chat.`);
      }
    },
  },
  {
    name: 'unban', aliases: ['unbanuser'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Lift a chat ban', usage: 'unban @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}unban @tag (or a numeric id)`);
      if (ctx.group.banned) delete ctx.group.banned[String(targetID)];
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'unban');
      const target = { id: targetID, name: ctx.targetName('them') };
      const img = await cards.renderAdminAction(target, 'unban', `✅ Ban lifted for ${target.name}.`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `✅ Ban lifted — ${target.name} is no longer banned in this chat.`);
      } else {
        await ctx.reply('✅ Ban lifted.');
      }
    },
  },
  {
    name: 'bannedlist', aliases: ['banlist'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Who is banned in this chat', usage: 'bannedlist',
    async execute(ctx) {
      const entries = Object.entries(ctx.group.banned || {});
      if (!entries.length) { await ctx.reply('Nobody is banned in this chat.'); return; }
      const list = entries.map(([id, v]) => ({ id, name: (v && v.name) || id, since: v && v.since }));
      const img = await cards.renderBannedList(list);
      if (img) {
        await ctx.replyAttachment(img, `🚫 ${list.length} banned user${list.length === 1 ? '' : 's'} in this chat`);
      } else {
        await ctx.reply(`⛔ Banned here:\n${list.map((e) => `• ${e.name} (${e.id})`).join('\n')}`);
      }
    },
  },
  {
    name: 'kick', aliases: ['remove'], category: 'Admin', permission: 'groupAdmin', cooldown: 5,
    description: 'Remove a member from the group (needs bot admin rights on FB)', usage: 'kick @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag who to kick (or reply to them): ${ctx.prefix}kick @tag`);
      if (String(targetID) === ctx.senderID) throw new Error("You can't kick yourself.");
      if (isOwner(ctx, targetID)) throw new Error('The bot owner cannot be kicked.');
      const api = ctx.api || {};
      const name = ctx.targetName('that user');
      try {
        if (typeof api.removeUserFromGroup === 'function') await api.removeUserFromGroup(String(targetID), ctx.threadID);
        else if (typeof api.removeMember === 'function') await api.removeMember(String(targetID), ctx.threadID);
        else throw new Error('This Facebook client cannot remove members — please remove them manually.');
      } catch (err) {
        throw new Error(`Couldn't remove ${name}: ${err.message} (the bot usually needs group-admin rights too).`);
      }
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, name, 'kick');
      const target = { id: targetID, name };
      const img = await cards.renderAdminAction(target, 'kick', `👢 ${name} was removed from the group.\n🔨 Chat admin action completed.`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `👢 ${name} was removed from the group.`);
      } else {
        await ctx.reply(`👢 ${name} was removed from the group.`);
      }
    },
  },
  {
    name: 'gcinfo', aliases: ['groupinfo', 'chatinfo'], category: 'Admin', cooldown: 5,
    description: 'This chat\'s settings', usage: 'gcinfo',
    async execute(ctx) {
      const g = ctx.group;
      await ctx.reply([
        `🧵 Thread: ${ctx.threadID}`,
        `🔤 Prefix: ${g.settings.prefix || ctx.config.prefix} (chat setting: ${g.settings.prefix || 'default'})`,
        `🛠️ Maintenance: ${g.settings.maintenance ? 'ON' : 'off'}`,
        `🚫 Disabled commands: ${(g.disabled || []).join(', ') || 'none'}`,
        `⛔ Banned users: ${Object.keys(g.banned || {}).length}`,
        `👥 Users tracked in store: ${ctx.store.allUsers().length} • 🧵 Chats: ${Object.keys(ctx.store.data.groups).length}`,
        `💵 Your wallet: ${moneyOf(ctx.user, ctx.user.money)}`,
      ].join('\n'));
    },
  },
  {
    name: 'owners', aliases: ['admins'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Bot owner ids (owner only)', usage: 'owners',
    async execute(ctx) {
      const ids = ctx.config.ownerIds || [];
      await ctx.reply(ids.length ? `👑 Bot owners:\n${ids.join('\n')}` : 'No owners configured — set ADMIN_IDS in the env.');
    },
  },
  {
    name: 'broadcast', aliases: ['announceall', 'msgall'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Send a message to every tracked user (owner only)', usage: 'broadcast <message>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}broadcast <message>`);
      if (!ctx.api || typeof ctx.api.sendMessage !== 'function') throw new Error('Messenger API not available — cannot broadcast.');
      const users = ctx.store.allUsers();
      let sent = 0;
      for (const u of users) {
        try {
          await ctx.api.sendMessage({ body: `📢 Broadcast from ${ctx.config.botName}:\n\n${ctx.rawArgs}` }, u.id, null, true);
          sent += 1;
        } catch { /* skip users we can't reach */ }
      }
      await ctx.reply(`📢 Broadcast sent to ${sent}/${users.length} users.`);
    },
  },
  {
    name: 'reload', aliases: ['reloadcmds'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Reload all command files (owner only)', usage: 'reload',
    async execute(ctx) {
      const { loadCommands } = require('../src/core/loader');
      const registry = loadCommands('./commands');
      ctx.engine.registry = registry;
      await ctx.reply(`🔄 Reloaded ${registry.list.length} commands across ${new Set(registry.list.map((c) => c.category)).size} categories.`);
    },
  },
  {
    name: 'clearuser', aliases: ['resetuser', 'wipeuser'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Reset a tracked user\'s data (owner only)', usage: 'clearuser @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}clearuser @tag|<id>`);
      if (isOwner(ctx, targetID) && String(targetID) !== ctx.senderID) {
        throw new Error("You can't reset another owner's data.");
      }
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const name = target.name;
      const fresh = defaultUser(targetID, name, ctx.store.defaults);
      fresh.money = ctx.store.defaults.starterMoney;
      fresh.energy = ctx.store.defaults.energyMax;
      fresh.settings = target.settings || fresh.settings; // keep the user's preferences
      ctx.store.data.users[targetID] = fresh;
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, name, 'clearuser');
      const img = await cards.renderAdminAction(target, 'clearuser', `🧹 ${name} (${targetID}) reset to default state.\n💵 Starter money, empty inventory, no pets/guild.`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🧹 ${name} (${targetID}) has been reset to default state.`);
      } else {
        await ctx.reply(`🧹 Reset user ${name} (${targetID}) to default state.`);
      }
    },
  },
  {
    name: 'givemoney', aliases: ['addmoney', 'setmoney'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Give money to a user (owner only)', usage: 'givemoney @tag|<id> <amount>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}givemoney @tag|<id> <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || ctx.args[1], 'Amount');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      ctx.svc.economy.addMoney(target, amt);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'givemoney');
      const img = await cards.renderAdminAction(target, 'givemoney', `💵 Gave $${formatMoney(amt)} to ${target.name}.\n💵 New wallet: $${formatMoney(target.money)}`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `💵 Gave $${formatMoney(amt)} to ${target.name}. Wallet: $${formatMoney(target.money)}`);
      } else {
        await ctx.reply(`💵 Gave $${formatMoney(amt)} to ${target.name}. Wallet: $${formatMoney(target.money)}`);
      }
    },
  },
  {
    name: 'giveitem', aliases: ['additem'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Give an item to a user (owner only)', usage: 'giveitem @tag|<id> <item> [qty]',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}giveitem @tag|<id> <item> [qty]`);
      const positional = ctx.args.filter((a) => !/^@?\d{5,}$/.test(String(a)) && !String(a).startsWith('@'));
      const item = String(positional[0] || '').toLowerCase();
      if (!item) throw new Error(`Usage: ${ctx.prefix}giveitem @tag|<id> <item> [qty]`);
      const qtyArg = positional.find((a) => /^\d+$/.test(String(a))) || positional[1] || 1;
      const qty = ctx.svc.economy.assertPositiveInt(qtyArg, 'Quantity');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      ctx.svc.items.addItem(target, item, qty);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'giveitem');
      const img = await cards.renderAdminAction(target, 'giveitem', `📦 Gave ${qty} x ${ctx.svc.items.nameOf(item)} to ${target.name}.`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `📦 Gave ${qty} x ${ctx.svc.items.nameOf(item)} to ${target.name}.`);
      } else {
        await ctx.reply(`📦 Gave ${qty} x ${ctx.svc.items.nameOf(item)} to ${target.name}.`);
      }
    },
  },
  {
    name: 'setlevel', aliases: ['setlvl'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Set a user\'s level (owner only)', usage: 'setlevel @tag|<id> <level>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}setlevel @tag|<id> <level>`);
      const lvl = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || ctx.args[1], 'Level');
      if (lvl > 1000) throw new Error('Level must be 1000 or less.');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      target.level = lvl;
      target.xp = ctx.svc.economy.xpThreshold(lvl);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'setlevel');
      const img = await cards.renderAdminAction(target, 'setlevel', `⭐ Set ${target.name} to Lv.${lvl}.\n⭐ XP threshold set to ${ctx.svc.economy.xpThreshold(lvl).toLocaleString('en-US')}.`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `⭐ Set ${target.name} to Lv.${lvl}.`);
      } else {
        await ctx.reply(`⭐ Set ${target.name} to Lv.${lvl}.`);
      }
    },
  },
  {
    name: 'setuserxp', aliases: ['addxp'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Set a user\'s XP (owner only)', usage: 'setuserxp @tag|<id> <xp>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}setuserxp @tag|<id> <xp>`);
      const xp = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || ctx.args[1], 'XP');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      target.xp = xp;
      target.level = ctx.svc.economy.levelFromXp(xp);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'setuserxp');
      const img = await cards.renderAdminAction(target, 'setuserxp', `⭐ Set ${target.name} to ${formatMoney(xp)} XP.\n⭐ New level: Lv.${target.level}.`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `⭐ Set ${target.name} to ${formatMoney(xp)} XP (Lv.${target.level}).`);
      } else {
        await ctx.reply(`⭐ Set ${target.name} to ${formatMoney(xp)} XP (Lv.${target.level}).`);
      }
    },
  },
  {
    name: 'setuserbank', aliases: ['setbank'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Set a user\'s bank balance (owner only)', usage: 'setuserbank @tag|<id> <amount>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}setuserbank @tag|<id> <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || ctx.args[1], 'Amount');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      target.bank = amt;
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'setuserbank');
      const img = await cards.renderAdminAction(target, 'setuserbank', `🏦 Set ${target.name}'s bank to $${formatMoney(amt)}.\n💵 Wallet: $${formatMoney(target.money)}`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🏦 Set ${target.name}'s bank to $${formatMoney(amt)}.`);
      } else {
        await ctx.reply(`🏦 Set ${target.name}'s bank to $${formatMoney(amt)}.`);
      }
    },
  },
  {
    name: 'forcebackup', aliases: ['forcesave', 'backup'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Force an immediate store save (owner only)', usage: 'forcebackup',
    async execute(ctx) {
      ctx.store.save();
      await ctx.reply(`💾 Store saved to ${ctx.store.path}.`);
    },
  },
  {
    name: 'userinfo', aliases: ['uinfo', 'detaileduser'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Detailed info about a tracked user (owner only)', usage: 'userinfo @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}userinfo @tag|<id>`);
      const u = ctx.store.getUser(targetID, ctx.targetName('them'));
      const settings = u.settings || {};
      const img = await cards.renderUserinfo(u, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `👤 ${u.name} (${u.id}) — full profile`);
      } else {
        await ctx.reply(
          `👤 ${u.name} (${u.id})\n` +
          `💵 $${formatMoney(u.money)} • 🏦 $${formatMoney(u.bank)} • 💎 ${u.gems || 0}\n` +
          `⭐ Lv.${u.level} • ${formatMoney(u.xp || 0)} XP\n` +
          `❤️ HP ${Math.floor(u.hp || 0)} • ⚡ ${Math.floor(u.energy || 0)}/100\n` +
          `🐾 Pets: ${(u.pets || []).length} • 🌾 Plots: ${(u.farm && u.farm.plots || []).length}\n` +
          `🏰 Guild: ${u.guild ? u.guild.name : 'none'} • ⚔️ Arena: ${u.arenaRating || 1000}\n` +
          `🌐 Lang: ${settings.language} • 💵 Cur: ${settings.currency} • 🔔 Notif: ${settings.notifications}`
        );
      }
    },
  },
  {
    name: 'storeinfo', aliases: ['storestats', 'dbstats'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Store statistics (owner only)', usage: 'storeinfo',
    async execute(ctx) {
      const users = ctx.store.allUsers();
      const groups = Object.keys(ctx.store.data.groups || {}).length;
      const totalMoney = users.reduce((s, u) => s + (u.money || 0), 0);
      const totalBank = users.reduce((s, u) => s + (u.bank || 0), 0);
      const totalGems = users.reduce((s, u) => s + (u.gems || 0), 0);
      await ctx.reply(
        `💾 Store Stats:\n` +
        `👥 Users: ${users.length} • 🧵 Groups: ${groups}\n` +
        `💵 Total cash: $${formatMoney(totalMoney)}\n` +
        `🏦 Total bank: $${formatMoney(totalBank)}\n` +
        `💎 Total gems: ${totalGems}\n` +
        `📁 Path: ${ctx.store.path || ':memory:'}`
      );
    },
  },
  {
    name: 'resetcooldowns', aliases: ['clearcooldowns'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Reset a user\'s command cooldowns (owner only)', usage: 'resetcooldowns @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID() || ctx.senderID;
      if (isOwner(ctx, targetID) && String(targetID) !== ctx.senderID) {
        throw new Error("You can't reset another owner's cooldowns.");
      }
      const target = { id: targetID, name: targetID === ctx.senderID ? ctx.user.name : ctx.targetName('them') };
      const cd = ctx.engine.cooldowns;
      cd.clearUser(targetID);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'resetcooldowns');
      const img = await cards.renderAdminAction(target, 'resetcooldowns', `⏳ Cooldowns reset for ${target.name}.\nNew commands will have no wait.`, ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `⏳ Cooldowns reset for ${target.name}. (New commands will have no wait.)`);
      } else {
        await ctx.reply(`⏳ Cooldowns reset for ${targetID}. (New commands will have no wait.)`);
      }
    },
  },
  {
    name: 'adminaudit', aliases: ['modlog'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Recent moderation actions in this chat', usage: 'adminaudit [page]',
    async execute(ctx) {
      const page = Math.max(1, ctx.svc.economy.assertPositiveInt(ctx.args[0] || 1, 'Page'));
      const log = (ctx.group.modLog || []).slice(0);
      if (!log.length) { await ctx.reply('No moderation actions logged yet.'); return; }
      const perPage = 8;
      const totalPages = Math.ceil(log.length / perPage);
      if (page > totalPages) throw new Error(`Page ${page} doesn't exist — there are ${totalPages} page${totalPages === 1 ? '' : 's'}.`);
      const slice = log.slice((page - 1) * perPage, page * perPage);
      const lines = slice.map((e) => {
        const when = new Date(e.at).toLocaleString('en-US', { timeZone: 'UTC' });
        const who = e.targetName || e.target || '(command)';
        return `• ${when} — ${e.actorName} \`${e.action}\` on ${who}`;
      });
      await ctx.reply(`📋 Mod log — page ${page}/${totalPages}:\n${lines.join('\n')}`);
    },
  },

  /* ---------------- mute / unmute ---------------- */
  {
    name: 'mute', aliases: ['silence'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Mute a user from commands for a duration', usage: 'mute @tag 10m',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}mute @tag <duration> e.g. ${ctx.prefix}mute @user 10m`);
      const ms = parseDuration(ctx.args[ctx.args.length - 1] || ctx.args[1]);
      if (!ms) throw new Error('Invalid duration — use e.g. 10m, 1h, 30s, 1d.');
      if (String(targetID) === ctx.senderID) throw new Error("You can't mute yourself.");
      if (isOwner(ctx, targetID)) throw new Error('The bot owner cannot be muted.');
      if (!ctx.group.muted) ctx.group.muted = {};
      ctx.group.muted[targetID] = { until: Date.now() + ms, reason: ctx.rawArgs, by: ctx.senderID };
      const target = { id: targetID, name: ctx.targetName('them') };
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'mute');
      await ctx.reply(`🔇 ${target.name} is muted for ${duration(ms)}.`);
    },
  },
  {
    name: 'unmute', aliases: ['unmuteuser'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Unmute a user', usage: 'unmute @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}unmute @tag`);
      if (!ctx.group.muted || !ctx.group.muted[targetID]) {
        throw new Error(`${ctx.targetName('them')} is not muted.`);
      }
      delete ctx.group.muted[targetID];
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'unmute');
      await ctx.reply(`🔊 ${ctx.targetName('them')} is unmuted.`);
    },
  },

  /* ---------------- warn / warnings / clearwarn ---------------- */
  {
    name: 'warn', category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Warn a user with a reason', usage: 'warn @user reason',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}warn @user <reason>`);
      const reason = ctx.rawArgs.slice(ctx.rawArgs.indexOf(' ') + 1).trim() || 'No reason given.';
      if (!ctx.group.warnings) ctx.group.warnings = {};
      if (!ctx.group.warnings[targetID]) ctx.group.warnings[targetID] = [];
      ctx.group.warnings[targetID].push({ reason, at: Date.now(), by: ctx.senderID });
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'warn');
      await ctx.reply(`⚠️ Warned ${ctx.targetName('them')}: ${reason}`);
    },
  },
  {
    name: 'warnings', aliases: ['warns'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Check a user\'s warnings', usage: 'warnings @user',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}warnings @user`);
      const warns = (ctx.group.warnings && ctx.group.warnings[targetID]) || [];
      if (!warns.length) { await ctx.reply(`✅ ${ctx.targetName('them')} has no warnings.`); return; }
      const list = warns.map((w, i) => `${i + 1}. ${w.reason} — by ${w.by} on ${new Date(w.at).toLocaleString()}`).join('\n');
      await ctx.reply(`⚠️ Warnings for ${ctx.targetName('them')} (${warns.length}):\n${list}`);
    },
  },
  {
    name: 'clearwarn', aliases: ['clearwarns'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Clear a user\'s warnings', usage: 'clearwarn @user',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}clearwarn @user`);
      if (!ctx.group.warnings || !ctx.group.warnings[targetID]) {
        throw new Error(`${ctx.targetName('them')} has no warnings to clear.`);
      }
      const count = ctx.group.warnings[targetID].length;
      delete ctx.group.warnings[targetID];
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'clearwarn');
      await ctx.reply(`✅ Cleared ${count} warning(s) for ${ctx.targetName('them')}.`);
    },
  },

  /* ---------------- promote / demote (group admin rights) ---------------- */
  {
    name: 'promote', aliases: ['makeadmin'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Promote a member to group admin (FB)', usage: 'promote @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}promote @tag`);
      const api = ctx.api || {};
      const fn = api.addAdmin || api.promoteUser || api.setGroupAdmin;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot promote members.');
      try { await fn(String(targetID), ctx.threadID); } catch (err) {
        throw new Error(`Couldn't promote ${ctx.targetName('them')}: ${err.message}`);
      }
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'promote');
      await ctx.reply(`👑 ${ctx.targetName('them')} is now a group admin.`);
    },
  },
  {
    name: 'demote', aliases: ['downgrade'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Remove group admin rights (FB)', usage: 'demote @tag',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}demote @tag`);
      const api = ctx.api || {};
      const fn = api.removeAdmin || api.demoteUser || api.unsetGroupAdmin;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot demote members.');
      try { await fn(String(targetID), ctx.threadID); } catch (err) {
        throw new Error(`Couldn't demote ${ctx.targetName('them')}: ${err.message}`);
      }
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'demote');
      await ctx.reply(`📉 ${ctx.targetName('them')} is no longer a group admin.`);
    },
  },

  /* ---------------- restart / shutdown ---------------- */
  {
    name: 'restart', aliases: ['reboot'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Restart the bot process (owner only)', usage: 'restart',
    async execute(ctx) {
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, 'restart', 'restart');
      await ctx.reply('🔄 Restarting bot process...');
      setTimeout(() => process.exit(0), 1000);
    },
  },
  {
    name: 'shutdown', aliases: ['stop', 'off'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Turn off the bot (owner only)', usage: 'shutdown',
    async execute(ctx) {
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, 'shutdown', 'shutdown');
      await ctx.reply('🛑 Shutting down...');
      setTimeout(() => process.exit(0), 1000);
    },
  },

  /* ---------------- eval / exec ---------------- */
  {
    name: 'eval', category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Evaluate JavaScript code live (owner only — dangerous)', usage: 'eval <code>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}eval <code>`);
      try {
        let result = eval(ctx.rawArgs);
        if (result != null && typeof result.then === 'function') result = await result;
        const out = typeof result === 'object' ? JSON.stringify(result, null, 2) : String(result);
        await ctx.reply(`📥 Result:\n${out.slice(0, 1500)}${out.length > 1500 ? '…' : ''}`);
      } catch (err) {
        await ctx.reply(`❌ Eval error: ${err.message}`);
      }
    },
  },
  {
    name: 'exec', category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Run a shell command (owner only — dangerous)', usage: 'exec <command>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}exec <command>`);
      const { exec } = require('child_process');
      const { promisify } = require('util');
      const execPromise = promisify(exec);
      try {
        const { stdout, stderr } = await execPromise(ctx.rawArgs, { timeout: 15000, maxBuffer: 1024 * 1024 });
        const out = (stdout || '').trim() + (stderr ? `\n${stderr.trim()}` : '');
        await ctx.reply(`📤 Output:\n${out.slice(0, 1500)}${out.length > 1500 ? '…' : ''}`);
      } catch (err) {
        const out = (err.stdout || '').trim() + (err.stderr ? `\n${err.stderr.trim()}` : '');
        await ctx.reply(`❌ Exit ${err.code}: ${err.message}\n${out.slice(0, 1500)}`);
      }
    },
  },

  /* ---------------- setname / setbio ---------------- */
  {
    name: 'setname', aliases: ['botname'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Change the bot\'s display name (owner only)', usage: 'setname <name>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}setname <name>`);
      ctx.config.botName = ctx.rawArgs.trim();
      ctx.store.data.meta.botName = ctx.config.botName;
      await ctx.reply(`🏷️ Bot name changed to "${ctx.config.botName}".`);
    },
  },
  {
    name: 'setbio', aliases: ['setbotbio'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Change the bot\'s bio (owner only)', usage: 'setbio <text>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}setbio <text>`);
      ctx.store.data.meta.botBio = ctx.rawArgs.trim();
      await ctx.reply(`📝 Bot bio updated.`);
    },
  },

  /* ---------------- join / leave group ---------------- */
  {
    name: 'join', aliases: ['joingroup'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Make the bot join a group by ID or invite link (owner only)', usage: 'join <groupID>',
    async execute(ctx) {
      const target = String(ctx.args[0] || '').trim();
      if (!target) throw new Error(`Usage: ${ctx.prefix}join <groupID|inviteLink>`);
      const api = ctx.api || {};
      const fn = api.createGroup || api.joinGroup || api.acceptInvite;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot join groups.');
      try { await fn(target); } catch (err) {
        throw new Error(`Couldn't join: ${err.message}`);
      }
      await ctx.reply(`✅ Joined: ${target}`);
    },
  },
  {
    name: 'leave', aliases: ['leavegroup'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Make the bot leave the current group (owner only)', usage: 'leave',
    async execute(ctx) {
      if (!ctx.threadID) throw new Error('No thread to leave from.');
      const api = ctx.api || {};
      const fn = api.leaveGroup || api.leaveThread;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot leave groups.');
      try { await fn(String(ctx.threadID)); } catch (err) {
        throw new Error(`Couldn't leave: ${err.message}`);
      }
      await ctx.reply('👋 Left the group.');
    },
  },

  /* ---------------- removemoney ---------------- */
  {
    name: 'removemoney', aliases: ['takemoney'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Take money from a user (owner only)', usage: 'removemoney @tag|<id> <amount>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}removemoney @tag|<id> <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || ctx.args[1], 'Amount');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      if ((target.money || 0) < amt) throw new Error(`${target.name} only has $${formatMoney(target.money)} — can't take $${formatMoney(amt)}.`);
      target.money -= amt;
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'removemoney');
      await ctx.reply(`💸 Took $${formatMoney(amt)} from ${target.name}.\n💵 New wallet: $${formatMoney(target.money)}`);
    },
  },

  /* ---------------- block / unblock (global) ---------------- */
  {
    name: 'block', aliases: ['globalban'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Globally block a user from the bot (owner only)', usage: 'block @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}block @tag|<id>`);
      if (isOwner(ctx, targetID)) throw new Error("You can't block another owner.");
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      ctx.store.blockUser(targetID, target.name);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'block');
      await ctx.reply(`🚫 ${target.name} (${targetID}) is globally blocked from the bot.`);
    },
  },
  {
    name: 'unblock', aliases: ['globalunban'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Unblock a globally blocked user (owner only)', usage: 'unblock @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}unblock @tag|<id>`);
      ctx.store.unblockUser(targetID);
      const target = { id: targetID, name: ctx.targetName('them') };
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'unblock');
      await ctx.reply(`✅ ${target.name} (${targetID}) is unblocked.`);
    },
  },

  /* ---------------- antilink / antispam / welcome ---------------- */
  {
    name: 'antilink', aliases: ['blocklinks'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Toggle link blocking in this chat', usage: 'antilink on|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}antilink on|off`);
      ctx.group.settings.antilink = v === 'on';
      await ctx.reply(v === 'on' ? '🔗 Anti-link ON — links will be removed.' : '✅ Anti-link OFF.');
    },
  },
  {
    name: 'antispam', aliases: ['spamprot'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Toggle anti-spam in this chat', usage: 'antispam on|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}antispam on|off`);
      ctx.group.settings.antispam = v === 'on';
      await ctx.reply(v === 'on' ? '🛡️ Anti-spam ON.' : '✅ Anti-spam OFF.');
    },
  },
  {
    name: 'autoreact', aliases: ['react'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Toggle auto reactions on commands in this chat', usage: 'autoreact on|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}autoreact on|off`);
      ctx.group.settings.autoreact = v === 'on';
      await ctx.reply(v === 'on' ? '😄 Auto reactions ON — bot will react to commands.' : '😐 Auto reactions OFF.');
    },
  },
  {
    name: 'welcome', aliases: ['welcomemsg'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Toggle welcome messages in this chat', usage: 'welcome on|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}welcome on|off`);
      ctx.group.settings.welcome = v === 'on';
      await ctx.reply(v === 'on' ? '👋 Welcome messages ON.' : '✅ Welcome messages OFF.');
    },
  },

  /* ---------------- lockgroup / unlockgroup ---------------- */
  {
    name: 'lockgroup', aliases: ['lock'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Lock the group — only admins can run commands', usage: 'lockgroup',
    async execute(ctx) {
      ctx.group.settings.lockgroup = true;
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, 'lockgroup', 'lockgroup');
      await ctx.reply('🔒 Group locked — only admins can use commands.');
    },
  },
  {
    name: 'unlockgroup', aliases: ['unlock'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Unlock the group — everyone can run commands', usage: 'unlockgroup',
    async execute(ctx) {
      ctx.group.settings.lockgroup = false;
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, 'unlockgroup', 'unlockgroup');
      await ctx.reply('🔓 Group unlocked.');
    },
  },

  /* ---------------- tagall / hidetag ---------------- */
  {
    name: 'tagall', aliases: ['mentionall'], category: 'Admin', permission: 'groupAdmin', cooldown: 5,
    description: 'Tag everyone in the group', usage: 'tagall',
    async execute(ctx) {
      const users = ctx.store.allUsers();
      if (!users.length) { await ctx.reply('No users tracked yet.'); return; }
      const mentions = users.map((u) => `${u.name} (${u.id})`).join(', ');
      await ctx.reply(`👥 @everyone:\n${mentions.slice(0, 3000)}${mentions.length > 3000 ? '…' : ''}`);
    },
  },
  {
    name: 'hidetag', aliases: ['silenttag'], category: 'Admin', permission: 'groupAdmin', cooldown: 5,
    description: 'Tag everyone silently with a message', usage: 'hidetag <text>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}hidetag <text>`);
      const users = ctx.store.allUsers();
      if (!users.length) { await ctx.reply('No users tracked yet.'); return; }
      await ctx.reply(`${ctx.rawArgs}\n\n— ${users.map((u) => u.name).join(', ')}`);
    },
  },

  /* ---------------- pin / unpin / delete / purge ---------------- */
  {
    name: 'pin', aliases: ['pinmsg'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Pin the replied-to message', usage: 'pin (reply to a message)',
    async execute(ctx) {
      const api = ctx.api || {};
      const fn = api.pinMessage || api.pin;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot pin messages.');
      const mid = ctx.event && ctx.event.messageID;
      if (!mid) throw new Error('Reply to a message to pin it.');
      try { await fn(String(ctx.threadID), String(mid)); } catch (err) {
        throw new Error(`Couldn't pin: ${err.message}`);
      }
      await ctx.reply('📌 Message pinned.');
    },
  },
  {
    name: 'unpin', aliases: ['unpinmsg'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Unpin the pinned message', usage: 'unpin',
    async execute(ctx) {
      const api = ctx.api || {};
      const fn = api.unpinMessage || api.unpin;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot unpin messages.');
      try { await fn(String(ctx.threadID)); } catch (err) {
        throw new Error(`Couldn't unpin: ${err.message}`);
      }
      await ctx.reply('📌 Pinned message removed.');
    },
  },
  {
    name: 'delete', aliases: ['del', 'deletemsg'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Delete the replied-to message', usage: 'delete (reply to a message)',
    async execute(ctx) {
      const api = ctx.api || {};
      const fn = api.deleteMessage || api.unsend;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot delete messages.');
      const mid = ctx.event && ctx.event.messageReply && ctx.event.messageReply.messageID;
      if (!mid) throw new Error('Reply to a message to delete it.');
      try { await fn(String(mid)); } catch (err) {
        throw new Error(`Couldn't delete: ${err.message}`);
      }
      await ctx.reply('🗑️ Message deleted.');
    },
  },
  {
    name: 'purge', aliases: ['clearmsgs'], category: 'Admin', permission: 'groupAdmin', cooldown: 5,
    description: 'Delete the last N messages', usage: 'purge 50',
    async execute(ctx) {
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Number of messages');
      if (amt > 200) throw new Error('Max purge is 200 messages.');
      const api = ctx.api || {};
      const fn = api.deleteMessage || api.unsend;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot delete messages.');
      let deleted = 0;
      try { await fn(String(ctx.event.messageID)); deleted += 1; } catch {}
      await ctx.reply(`🗑️ Purged ${deleted} message(s). (Full message-history purge requires tracking message IDs per chat — planned.)`);
    },
  },

  /* ---------------- slowmode ---------------- */
  {
    name: 'slowmode', aliases: ['slow'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Set slowmode delay between messages', usage: 'slowmode 5s | off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v === 'off') {
        ctx.group.settings.slowmode = 0;
        await ctx.reply('⏱️ Slowmode OFF.');
        return;
      }
      const ms = parseDuration(v);
      if (ms == null || ms < 0) throw new Error(`Usage: ${ctx.prefix}slowmode <duration> e.g. 5s, 30s, 1m | off`);
      if (ms > 3600000) throw new Error('Max slowmode is 1 hour.');
      ctx.group.settings.slowmode = ms;
      await ctx.reply(`⏱️ Slowmode set to ${duration(ms)}.`);
    },
  },

  /* ---------------- setgroupname / setgrouppic / setgroupdesc ---------------- */
  {
    name: 'setgroupname', aliases: ['groupname'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Change the group name (FB)', usage: 'setgroupname <name>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}setgroupname <name>`);
      const api = ctx.api || {};
      const fn = api.setGroupName || api.changeGroupName;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot change group names.');
      try { await fn(ctx.rawArgs.trim(), String(ctx.threadID)); } catch (err) {
        throw new Error(`Couldn't rename: ${err.message}`);
      }
      ctx.group.name = ctx.rawArgs.trim();
      await ctx.reply(`🏷️ Group renamed to "${ctx.group.name}".`);
    },
  },
  {
    name: 'setgrouppic', aliases: ['groupicon'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Change the group picture (reply to an image)', usage: 'setgrouppic (reply to image)',
    async execute(ctx) {
      const api = ctx.api || {};
      const fn = api.changeGroupImage || api.setGroupImage;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot change group images.');
      const attachment = ctx.event && ctx.event.attachment;
      if (!attachment) throw new Error('Reply to an image to set it as the group picture.');
      try { await fn(attachment, String(ctx.threadID)); } catch (err) {
        throw new Error(`Couldn't set group pic: ${err.message}`);
      }
      await ctx.reply('🖼️ Group picture updated.');
    },
  },
  {
    name: 'setgroupdesc', aliases: ['groupdesc'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Change the group description (FB)', usage: 'setgroupdesc <text>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}setgroupdesc <text>`);
      const api = ctx.api || {};
      const fn = api.setGroupDescription || api.changeGroupDescription;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot change group descriptions.');
      try { await fn(ctx.rawArgs.trim(), String(ctx.threadID)); } catch (err) {
        throw new Error(`Couldn't set description: ${err.message}`);
      }
      await ctx.reply(`📝 Group description updated.`);
    },
  },

  /* ---------------- invite / revoke ---------------- */
  {
    name: 'invite', aliases: ['grouplink', 'invitelink'], category: 'Admin', permission: 'groupAdmin', cooldown: 5,
    description: 'Get the group invite link', usage: 'invite',
    async execute(ctx) {
      const api = ctx.api || {};
      const fn = api.getGroupInviteLink || api.createInvite;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot generate invite links.');
      try {
        const link = await fn(String(ctx.threadID));
        await ctx.reply(`🔗 Group invite: ${link}`);
      } catch (err) {
        throw new Error(`Couldn't get invite link: ${err.message}`);
      }
    },
  },
  {
    name: 'revoke', aliases: ['resetlink'], category: 'Admin', permission: 'groupAdmin', cooldown: 5,
    description: 'Reset the group invite link', usage: 'revoke',
    async execute(ctx) {
      const api = ctx.api || {};
      const fn = api.revokeGroupInvite || api.resetInvite;
      if (typeof fn !== 'function') throw new Error('This Facebook client cannot revoke invite links.');
      try { await fn(String(ctx.threadID)); } catch (err) {
        throw new Error(`Couldn't revoke link: ${err.message}`);
      }
      await ctx.reply('🔄 Invite link reset.');
    },
  },

  /* ---------------- adminlist ---------------- */
  {
    name: 'adminlist', aliases: ['groupadmins'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'List group admins (FB)', usage: 'adminlist',
    async execute(ctx) {
      const api = ctx.api || {};
      if (typeof api.getThreadInfo !== 'function') throw new Error('This Facebook client cannot fetch thread info.');
      try {
        const info = await api.getThreadInfo(String(ctx.threadID));
        const admins = ((info && info.adminIDs) || []).map((a) => a.id || a);
        if (!admins.length) { await ctx.reply('No admins found.'); return; }
        await ctx.reply(`👑 Group admins:\n${admins.join('\n')}`);
      } catch (err) {
        throw new Error(`Couldn't fetch admins: ${err.message}`);
      }
    },
  },

  /* ---------------- addadmin / removeadmin (bot admins) ---------------- */
  {
    name: 'addadmin', aliases: ['botadmin'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Add a bot admin (owner only)', usage: 'addadmin @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}addadmin @tag|<id>`);
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      ctx.store.addBotAdmin(targetID);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, target.name, 'addadmin');
      await ctx.reply(`👑 ${target.name} (${targetID}) added as a bot admin.`);
    },
  },
  {
    name: 'removeadmin', aliases: ['unbotadmin'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Remove a bot admin (owner only)', usage: 'removeadmin @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}removeadmin @tag|<id>`);
      if (isOwner(ctx, targetID) && String(targetID) !== ctx.senderID) {
        throw new Error("You can't remove another owner's admin status.");
      }
      ctx.store.removeBotAdmin(targetID);
      const target = { id: targetID, name: ctx.targetName('them') };
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'removeadmin');
      await ctx.reply(`📉 ${target.name} (${targetID}) removed from bot admins.`);
    },
  },

  /* ---------------- setnickname ---------------- */
  {
    name: 'setnickname', aliases: ['nickset'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Set a custom nickname for a user in this group', usage: 'setnickname @user <name>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}setnickname @user <name>`);
      const name = ctx.rawArgs.slice(ctx.rawArgs.indexOf(' ') + 1).trim();
      if (!name) throw new Error(`Usage: ${ctx.prefix}setnickname @user <name>`);
      if (!ctx.group.nicknames) ctx.group.nicknames = {};
      ctx.group.nicknames[String(targetID)] = name;
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'setnickname');
      await ctx.reply(`📛 Nickname set for ${ctx.targetName('them')}: "${name}".`);
    },
  },

  /* ---------------- antibot ---------------- */
  {
    name: 'antibot', aliases: ['blockbots'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Block other bots from this group', usage: 'antibot on|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}antibot on|off`);
      ctx.group.settings.antibot = v === 'on';
      await ctx.reply(v === 'on' ? '🤖 Anti-bot ON — bots will be blocked.' : '✅ Anti-bot OFF.');
    },
  },

  /* ---------------- antidelete ---------------- */
  {
    name: 'antidelete', aliases: ['antidel', 'showdelete'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Track and show deleted messages', usage: 'antidelete on|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}antidelete on|off`);
      ctx.group.settings.antidelete = v === 'on';
      if (!ctx.group.deletedMsgs) ctx.group.deletedMsgs = [];
      await ctx.reply(v === 'on' ? '🗑️ Anti-delete ON — deleted messages will be tracked.' : '✅ Anti-delete OFF.');
    },
  },

  /* ---------------- autokick ---------------- */
  {
    name: 'autokick', aliases: ['antikick'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Auto-kick users who trigger anti-spam', usage: 'autokick on|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}autokick on|off`);
      ctx.group.settings.autokick = v === 'on';
      await ctx.reply(v === 'on' ? '🦶 Auto-kick ON — spammers will be kicked.' : '✅ Auto-kick OFF.');
    },
  },

  /* ---------------- autoadd ---------------- */
  {
    name: 'autoadd', aliases: ['autoaddmember'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Auto-add users who message the bot to this group', usage: 'autoadd on|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'on' && v !== 'off') throw new Error(`Usage: ${ctx.prefix}autoadd on|off`);
      ctx.group.settings.autoadd = v === 'on';
      await ctx.reply(v === 'on' ? '📥 Auto-add ON — new messagers will be added to the group.' : '✅ Auto-add OFF.');
    },
  },

  /* ---------------- pending / approve / deny ---------------- */
  {
    name: 'pending', aliases: ['pendinglist', 'awaiting'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'List users pending group approval', usage: 'pending',
    async execute(ctx) {
      const pend = ctx.group.pending || {};
      const ids = Object.keys(pend);
      if (!ids.length) { await ctx.reply('✅ No users pending approval.'); return; }
      const lines = ids.map((uid) => {
        const p = pend[uid];
        return `• ${p.name || uid} (${uid}) — ${new Date(p.at).toLocaleString()}`;
      }).join('\n');
      await ctx.reply(`⏳ Pending approval (${ids.length}):\n${lines.slice(0, 3000)}${lines.length > 3000 ? '\n…' : ''}`);
    },
  },
  {
    name: 'approve', aliases: ['accept', 'addpending'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Approve a pending user and add them to the group', usage: 'approve @user|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}approve @user|<id>`);
      const pend = ctx.group.pending || {};
      if (!pend[String(targetID)]) {
        throw new Error(`${ctx.targetName('them')} is not pending approval.`);
      }
      const api = ctx.api || {};
      const addFn = api.addUserToGroup || api.addToGroup;
      if (typeof addFn !== 'function') throw new Error('This Facebook client cannot add members.');
      const pendingName = pend[String(targetID)]?.name || targetID;
      try { await addFn(String(targetID), String(ctx.threadID)); } catch (err) {
        throw new Error(`Couldn't add ${ctx.targetName('them')}: ${err.message}`);
      }
      delete pend[String(targetID)];
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, pendingName, 'approve');
      await ctx.reply(`✅ ${pendingName} approved and added to the group.`);
    },
  },
  {
    name: 'deny', aliases: ['reject', 'removepending'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Deny a pending user and remove them from the queue', usage: 'deny @user|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}deny @user|<id>`);
      const pend = ctx.group.pending || {};
      if (!pend[String(targetID)]) {
        throw new Error(`${ctx.targetName('them')} is not pending approval.`);
      }
      const name = pend[String(targetID)].name || targetID;
      delete pend[String(targetID)];
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, name, 'deny');
      await ctx.reply(`❌ ${name} denied and removed from pending.`);
    },
  },

  /* ---------------- setwelcome ---------------- */
  {
    name: 'setwelcome', aliases: ['setwelcometext'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Set a custom welcome message', usage: 'setwelcome <text>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}setwelcome <text>`);
      ctx.group.settings.welcomeText = ctx.rawArgs.trim();
      await ctx.reply(`👋 Custom welcome text set.`);

    },
  },

  /* ---------------- setgoodbye ---------------- */
  {
    name: 'setgoodbye', aliases: ['setgoodbyetext'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Set a custom goodbye message', usage: 'setgoodbye <text>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}setgoodbye <text>`);
      ctx.group.settings.goodbyeText = ctx.rawArgs.trim();
      await ctx.reply(`👋 Custom goodbye text set.`);
    },
  },

  /* ---------------- grouplock ---------------- */
  {
    name: 'grouplock', aliases: ['locksettings'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Lock group name/picture from being changed', usage: 'grouplock name|pic|both|off',
    async execute(ctx) {
      const v = String(ctx.args[0] || '').toLowerCase();
      if (v !== 'name' && v !== 'pic' && v !== 'both' && v !== 'off') {
        throw new Error(`Usage: ${ctx.prefix}grouplock name|pic|both|off`);
      }
      ctx.group.settings.grouplock = v === 'off' ? null : v;
      await ctx.reply(`🔒 Group lock set to "${v}".`);
    },
  },

  /* ---------------- whitelist ---------------- */
  {
    name: 'whitelist', aliases: ['allow', 'bypass'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Let a user bypass antilink/antispam/blacklist', usage: 'whitelist @user',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}whitelist @user`);
      if (!ctx.group.whitelist) ctx.group.whitelist = {};
      ctx.group.whitelist[String(targetID)] = true;
      logModAction(ctx.group, ctx.senderID, ctx.user.name, targetID, ctx.targetName('them'), 'whitelist');
      await ctx.reply(`✅ ${ctx.targetName('them')} is whitelisted in this group.`);
    },
  },

  /* ---------------- blacklist ---------------- */
  {
    name: 'blacklist', aliases: ['banword'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Ban a word in this group', usage: 'blacklist <word>',
    async execute(ctx) {
      if (!ctx.rawArgs) throw new Error(`Usage: ${ctx.prefix}blacklist <word>`);
      const word = ctx.rawArgs.trim();
      if (!ctx.group.blacklist) ctx.group.blacklist = [];
      if (ctx.group.blacklist.includes(word)) throw new Error(`"${word}" is already blacklisted.`);
      ctx.group.blacklist.push(word);
      logModAction(ctx.group, ctx.senderID, ctx.user.name, null, word, 'blacklist');
      await ctx.reply(`🚫 "${word}" is now blacklisted in this group.`);
    },
  },

  /* ---------------- spy (owner only) ---------------- */
  {
    name: 'spy', aliases: ['whois', 'profileinfo'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'Look up a user\'s public Facebook profile info (owner only)', usage: 'spy @user|<id> (reply to a message)',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}spy @user|<id> (reply to a message)`);
      const api = ctx.api || {};
      if (typeof api.getUserInfo !== 'function') throw new Error('This Facebook client cannot fetch user info.');
      try {
        const info = await api.getUserInfo(String(targetID));
        const user = info[String(targetID)];
        if (!user) throw new Error(`Couldn't find profile for ${targetID}.`);
        const lines = [];
        lines.push(`👤 Name: ${user.name || 'N/A'}`);
        if (user.firstName || user.lastName) lines.push(`🏷️ First/Last: ${(user.firstName || '')} ${(user.lastName || '')}`.trim());
        if (user.gender) lines.push(`⚧ Gender: ${user.gender}`);
        if (user.profileUrl) lines.push(`🔗 Profile: ${user.profileUrl}`);
        if (user.vanity) lines.push(`🔗 Vanity: ${user.vanity}`);
        if (user.isFriend !== undefined) lines.push(`🤝 Friend: ${user.isFriend ? 'Yes' : 'No'}`);
        if (user.type) lines.push(`📱 Type: ${user.type}`);
        if (user.isBirthdayDataLocked !== undefined) lines.push(`🎂 Birthday locked: ${user.isBirthdayDataLocked ? 'Yes' : 'No'}`);
        if (user.thumbSrc) lines.push(`🖼️ Thumb: ${user.thumbSrc}`);
        lines.push('');
        lines.push('⚠️ Facebook restricts most private profile data via the chat API:');
        lines.push('   Cover photos, bio, phone number, age, join date, hometown');
        lines.push('   are NOT available through this interface.');
        lines.push('');
        lines.push('💡 Only public fields returned by getUserInfo are shown above.');
        await ctx.reply(`🔍 Spy profile for ${targetID}:\n${lines.join('\n')}`);
      } catch (err) {
        throw new Error(`Couldn't fetch profile: ${err.message}`);
      }
    },
  },

  /* ---------------- gclist ---------------- */
  {
    name: 'gclist', aliases: ['gc list', 'members', 'memberlist'], category: 'Admin', permission: 'groupAdmin', cooldown: 5,
    description: 'List all members of this group chat', usage: 'gclist',
    async execute(ctx) {
      const api = ctx.api || {};
      if (typeof api.getThreadInfo !== 'function') throw new Error('This Facebook client cannot fetch thread info.');
      try {
        const info = await api.getThreadInfo(String(ctx.threadID));
        const participants = (info && info.participantIDs) || [];
        if (!participants.length) { await ctx.reply('No members found.'); return; }
        const userInfo = await api.getUserInfo(participants.map(String));
        const lines = participants.map((uid, i) => {
          const u = userInfo[String(uid)];
          const name = u ? (u.name || uid) : uid;
          const pfp = u && u.thumbSrc ? '🖼️' : '❌';
          return `${i + 1}. ${pfp} ${name} (${uid})`;
        }).join('\n');
        await ctx.reply(`👥 Group members (${participants.length}):\n${lines.slice(0, 3000)}${lines.length > 3000 ? '\n…' : ''}`);
      } catch (err) {
        throw new Error(`Couldn't fetch members: ${err.message}`);
      }
    },
  },

  /* ---------------- gccleanup ---------------- */
  {
    name: 'gccleanup', aliases: ['gcclean', 'cleangc'], category: 'Admin', permission: 'owner', cooldown: 10,
    description: 'Remove suspended/disabled accounts and accounts with no profile picture from this group (owner only)', usage: 'gccleanup',
    async execute(ctx) {
      const api = ctx.api || {};
      if (typeof api.getThreadInfo !== 'function') throw new Error('This Facebook client cannot fetch thread info.');
      if (typeof api.removeUserFromGroup !== 'function') throw new Error('This Facebook client cannot remove members.');
      try {
        const info = await api.getThreadInfo(String(ctx.threadID));
        const participants = (info && info.participantIDs) || [];
        if (!participants.length) { await ctx.reply('No members found.'); return; }

        const userInfo = await api.getUserInfo(participants.map(String));
        const toRemove = [];
        for (const uid of participants) {
          const u = userInfo[String(uid)];
          if (!u) {
            toRemove.push({ id: uid, reason: 'suspended/disabled (no profile data)' });
            continue;
          }
          if (!u.thumbSrc) {
            toRemove.push({ id: uid, reason: 'no profile picture' });
          }
        }

        if (!toRemove.length) {
          await ctx.reply('✅ No accounts to remove — all members have profiles.');
          return;
        }

        let removed = 0;
        let failed = 0;
        for (const m of toRemove) {
          try {
            await api.removeUserFromGroup(String(m.id), String(ctx.threadID));
            removed += 1;
            await new Promise(resolve => setTimeout(resolve, 1500));
          } catch {
            failed += 1;
          }
        }

        const lines = toRemove.map((m, i) => `${i + 1}. ${m.id} — ${m.reason}`).join('\n');
        await ctx.reply(`🧹 GC cleanup done:\n✅ Removed: ${removed}\n❌ Failed: ${failed}\n\n${lines.slice(0, 2000)}${lines.length > 2000 ? '\n…' : ''}`);
      } catch (err) {
        throw new Error(`GC cleanup failed: ${err.message}`);
      }
    },
  },

  /* ---------------- mygcs ---------------- */
  {
    name: 'mygcs', aliases: ['allgcs', 'botgcs', 'mygroups'], category: 'Admin', permission: 'owner', cooldown: 5,
    description: 'List all group chats the bot is in (owner only)', usage: 'mygcs',
    async execute(ctx) {
      const groups = ctx.store.allGroups();
      if (!groups.length) { await ctx.reply('The bot is not in any groups yet.'); return; }
      const lines = groups.map((g, i) => {
        return `${i + 1}. ${g.name || '(unnamed)'} — ID: ${g.id}`;
      }).join('\n');
      await ctx.reply(`🏠 Groups the bot is in (${groups.length}):\n${lines.slice(0, 3000)}${lines.length > 3000 ? '\n…' : ''}`);
    },
  },

  /* ---------------- approvegc / denygc / pendinggcs ---------------- */
  {
    name: 'approvegc', aliases: ['allowgc'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Approve a group for bot use by number or ID (owner only)', usage: 'approvegc <#>|<groupID>',
    async execute(ctx) {
      const input = String(ctx.args[0] || '');
      if (!input) throw new Error(`Usage: ${ctx.prefix}approvegc <#>|<groupID>`);
      const pending = ctx.store.pendingGroups();
      const ids = Object.keys(pending);
      let gid = input;
      if (/^\d+$/.test(input)) {
        const n = Number(input);
        if (n < 1 || n > ids.length) throw new Error(`No pending group #${n}. Use ${ctx.prefix}pendinggcs to see the list.`);
        gid = ids[n - 1];
      }
      const groups = ctx.store.allGroups();
      const g = groups.find((x) => String(x.id) === String(gid));
      if (!g) throw new Error(`Group ${gid} not found in tracked groups.`);
      ctx.store.approveGroup(gid, g.name || 'Group');
      await ctx.reply(`✅ Group "${g.name || gid}" (${gid}) approved. The bot can now work there.`);
    },
  },
  {
    name: 'denygc', aliases: ['disallowgc'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Deny a pending group by number or ID (owner only)', usage: 'denygc <#>|<groupID>',
    async execute(ctx) {
      const input = String(ctx.args[0] || '');
      if (!input) throw new Error(`Usage: ${ctx.prefix}denygc <#>|<groupID>`);
      const pending = ctx.store.pendingGroups();
      const ids = Object.keys(pending);
      let gid = input;
      if (/^\d+$/.test(input)) {
        const n = Number(input);
        if (n < 1 || n > ids.length) throw new Error(`No pending group #${n}. Use ${ctx.prefix}pendinggcs to see the list.`);
        gid = ids[n - 1];
      }
      ctx.store.denyGroup(gid);
      await ctx.reply(`❌ Group ${gid} denied and removed from pending.`);
    },
  },
  {
    name: 'pendinggcs', aliases: ['pendinggroups', 'gcpending'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'List groups pending owner approval (owner only)', usage: 'pendinggcs',
    async execute(ctx) {
      const pending = ctx.store.pendingGroups();
      const ids = Object.keys(pending);
      if (!ids.length) { await ctx.reply('✅ No groups pending approval.'); return; }
      const lines = ids.map((gid, i) => {
        const p = pending[gid];
        return `${i + 1}. ${p.name || gid} (${gid}) — added by ${p.addedBy || 'unknown'} on ${new Date(p.at).toLocaleString()}`;
      }).join('\n');
      await ctx.reply(`⏳ Groups pending approval (${ids.length}):\n${lines.slice(0, 3000)}${lines.length > 3000 ? '\n…' : ''}\n\n💡 Use ${ctx.prefix}approvegc <#> or ${ctx.prefix}denygc <#> to act on a numbered item.`);
    },
  },

  /* ---------------- economy helpers ---------------- */

  {
    name: 'addgems', aliases: ['setgems'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Add gems to a user (owner only)', usage: 'addgems @tag <amount>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone to give gems to: ${ctx.prefix}addgems @tag <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || ctx.args[1], 'Gems');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      target.gems = (target.gems || 0) + amt;
      await ctx.store.saveSoon?.();
      await ctx.reply(`💎 Added ${amt} gems to ${target.name}. Total: ${target.gems}`);
    },
  },

  {
    name: 'setenergy', aliases: ['sethp'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Set user energy/HP (owner only)', usage: 'setenergy @tag <amount>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone: ${ctx.prefix}setenergy @tag <amount>`);
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || ctx.args[1], 'Energy');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      target.energy = Math.min(amt, ctx.store.defaults.energyMax || 100);
      target.hp = Math.max(0, amt);
      await ctx.store.saveSoon?.();
      await ctx.reply(`⚡ Set ${target.name}'s energy to ${target.energy} and HP to ${target.hp}.`);
    },
  },

  {
    name: 'removeitem', aliases: ['takeitem'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Remove an item from a user\'s inventory (owner only)', usage: 'removeitem @tag <itemKey> [qty]',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Tag someone: ${ctx.prefix}removeitem @tag <itemKey> [qty]`);
      const key = ctx.args[ctx.args.length - 2] || ctx.args[0];
      if (!key || /^\d+$/.test(key)) throw new Error(`Usage: ${ctx.prefix}removeitem @tag <itemKey> [qty]`);
      const qty = ctx.svc.economy.assertPositiveInt(ctx.args[ctx.args.length - 1] || 1, 'Quantity');
      const target = ctx.store.getUser(targetID, ctx.targetName('them'));
      const removed = ctx.svc.items.removeItem(target, key, qty);
      await ctx.store.saveSoon?.();
      await ctx.reply(`🗑️ Removed ${removed} x ${ctx.svc.items.nameOf(key)} from ${target.name}'s inventory.`);
    },
  },

  /* ---------------- system info ---------------- */

  {
    name: 'botstats', aliases: ['bstats'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Overall bot statistics (owner only)', usage: 'botstats',
    async execute(ctx) {
      const users = ctx.store.allUsers();
      const groups = ctx.store.allGroups();
      let totalMoney = 0, totalBank = 0, totalGems = 0;
      for (const u of users) {
        totalMoney += u.money || 0;
        totalBank += u.bank || 0;
        totalGems += u.gems || 0;
      }
      const blocked = Object.keys(ctx.store.data.meta.blocked || {}).length;
      const botAdmins = (ctx.store.data.meta.botAdmins || []).length;
      await ctx.reply(
        `📊 Bot Statistics:\n` +
        `👥 Users: ${users.length}\n` +
        `💬 Groups: ${groups.length}\n` +
        `💵 Total Cash: $${totalMoney.toLocaleString('en-US')}\n` +
        `🏦 Total Bank: $${totalBank.toLocaleString('en-US')}\n` +
        `💎 Total Gems: ${totalGems}\n` +
        `🚫 Blocked: ${blocked}\n` +
        `👮 Bot Admins: ${botAdmins}\n` +
        `📦 Store path: ${ctx.store.path || ':memory:'}`
      );
    },
  },

  {
    name: 'usersearch', aliases: ['finduser'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Search users by name (owner only)', usage: 'usersearch <name>',
    async execute(ctx) {
      const q = String(ctx.rawArgs || '').toLowerCase().trim();
      if (!q) throw new Error(`Usage: ${ctx.prefix}usersearch <name>`);
      const users = ctx.store.allUsers().filter((u) => String(u.name || '').toLowerCase().includes(q));
      if (!users.length) { await ctx.reply(`No users matching "${q}".`); return; }
      const lines = users.slice(0, 20).map((u) => {
        const tag = u.partner ? ` (partner: ${u.partner.name})` : '';
        return `• ${u.name} — $${(u.money || 0).toLocaleString('en-US')} ${tag}`;
      }).join('\n');
      await ctx.reply(`🔍 Users matching "${q}" (${users.length}):\n${lines}${users.length > 20 ? '\n…' : ''}`);
    },
  },

  {
    name: 'setstartermoney', aliases: ['startermoney'], category: 'Admin', permission: 'owner', cooldown: 3,
    description: 'Change default starter money for new users (owner only)', usage: 'setstartermoney <amount>',
    async execute(ctx) {
      const amt = ctx.svc.economy.assertPositiveInt(ctx.args[0], 'Starter money');
      ctx.store.defaults.starterMoney = amt;
      ctx.config.tuning.starterMoney = amt;
      await ctx.store.saveSoon?.();
      await ctx.reply(`💵 Default starter money set to $${amt.toLocaleString('en-US')}.`);
    },
  },
];
