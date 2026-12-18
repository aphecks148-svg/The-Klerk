'use strict';
const { formatMoney, moneyOf } = require('../src/core/helpers');
const cards = require('../src/cards');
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
      const fresh = ctx.store.defaultUser(targetID, name);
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
];
