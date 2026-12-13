'use strict';
const { formatMoney } = require('../src/core/helpers');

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
        await ctx.reply(`Prefix reset to the bot default "${ctx.config.prefix}".`);
        return;
      }
      if (val.length > 3 || /\s/.test(val)) throw new Error('Prefix must be 1-3 characters with no spaces.');
      ctx.group.settings.prefix = val;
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
      await ctx.reply(`⛔ ${ctx.targetName('them')} is banned from commands in this chat.`);
    },
  },
  {
    name: 'unban', aliases: ['unbanuser'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Lift a chat ban', usage: 'unban @tag|<id>',
    async execute(ctx) {
      const targetID = ctx.targetID();
      if (!targetID) throw new Error(`Usage: ${ctx.prefix}unban @tag (or a numeric id)`);
      if (ctx.group.banned) delete ctx.group.banned[String(targetID)];
      await ctx.reply('✅ Ban lifted.');
    },
  },
  {
    name: 'bannedlist', aliases: ['banlist'], category: 'Admin', permission: 'groupAdmin', cooldown: 3,
    description: 'Who is banned in this chat', usage: 'bannedlist',
    async execute(ctx) {
      const entries = Object.entries(ctx.group.banned || {});
      if (!entries.length) { await ctx.reply('Nobody is banned in this chat.'); return; }
      await ctx.reply(`⛔ Banned here:\n${entries.map(([id, v]) => `• ${v && v.name ? v.name : id} (${id})`).join('\n')}`);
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
      await ctx.reply(`👢 ${name} was removed from the group.`);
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
        `👥 Players tracked here: ${Object.keys(ctx.store.data.groups).length ? '—' : '0'} chats total in store: ${Object.keys(ctx.store.data.groups).length}`,
        `💵 Your wallet: $${formatMoney(ctx.user.money)}`,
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
];
