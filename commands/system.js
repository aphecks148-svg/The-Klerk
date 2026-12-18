'use strict';
const cards = require('../src/cards');
const economy = require('../src/services/economy');
const { formatMoney, bar, duration } = require('../src/core/helpers');

function profileText(ctx) {
  const u = ctx.user;
  economy.ensureHp(u);
  const cur = (u.xp || 0) - economy.xpThreshold(u.level || 1);
  const next = economy.xpThreshold((u.level || 1) + 1) - economy.xpThreshold(u.level || 1);
  const skillLine = Object.entries(u.skills || {})
    .map(([s, xp]) => `${s} Lv.${economy.skillLevel(xp)}`).join(' • ');
  const lines = [
    `👤 ${u.name} — Lv.${u.level} ${bar(cur, next, 12)} ${cur.toLocaleString('en-US')}/${next.toLocaleString('en-US')} XP`,
    `💵 Cash $${formatMoney(u.money)} • 🏦 Bank $${formatMoney(u.bank)} • 💎 ${u.gems || 0}`,
    `❤️ HP ${Math.floor(u.hp)}/${economy.maxHp(u)} • ⚡ Energy ${Math.floor(u.energy || 0)}/100`,
    `🎯 ${skillLine}`,
  ];
  if (u.pet && u.pet.name) lines.push(`🐾 Pet: ${u.pet.name}`);
  const pet = (ctx.svc.pets.activePet(u));
  if (pet) lines.push(`🐾 Pet: ${pet.name} (Lv.${pet.level})`);
  if (u.car || u.weapon) lines.push(`🚗 Car: ${u.car || 'none'} • 🔫 Weapon: ${u.weapon || 'none'}`);
  if ((u.wanted || 0) > 0) lines.push(`⭐ Wanted level: ${u.wanted}`);
  if (ctx.svc.gta.isJailed(u)) lines.push('⛓️ Currently in jail — !bribe to get out.');
  if (u.partner) lines.push(`💍 Partner: ${u.partner.name}`);
  if (u.bestie) lines.push(`👯 Bestie: ${u.bestie.name}`);
  return lines.join('\n');
}

module.exports = [
  {
    name: 'ping', aliases: ['pong'], category: 'System', cooldown: 2,
    description: 'Check the bot is alive', usage: 'ping',
    async execute(ctx) {
      const t = Date.now();
      await ctx.reply(`🏓 Pong! (${Date.now() - t}ms)`);
    },
  },
  {
    name: 'help', aliases: ['menu', 'commands'], category: 'System',
    description: 'List commands, optionally for one category', usage: 'help [category]',
    async execute(ctx) {
      const { list } = ctx.registry;
      const wanted = (ctx.args[0] || '').toLowerCase();
      const byCat = new Map();
      for (const c of list) {
        if (!byCat.has(c.category)) byCat.set(c.category, []);
        byCat.get(c.category).push(c);
      }
      const lines = [`${ctx.config.botName || 'The Klerk'} — ${list.length} commands (prefix ${ctx.prefix})`];
      for (const [cat, cmds] of [...byCat.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        if (wanted && cat.toLowerCase() !== wanted) continue;
        lines.push('', `📂 ${cat} (${cmds.length}):`);
        for (const c of cmds) {
          lines.push(`  ${ctx.prefix}${c.name}${c.usage ? ` <${c.usage}>` : ''}`);
        }
      }
      if (wanted && !lines.length) lines.push(`No category "${ctx.args[0]}". Try: ${[...byCat.keys()].join(', ')}`);
      lines.push('', `Tip: ${ctx.prefix}help <category> e.g. ${ctx.prefix}help economy`);
      await ctx.reply(lines.join('\n').slice(0, 8000));
    },
  },
  {
    name: 'uptime', aliases: ['up'], category: 'System', cooldown: 5,
    description: 'How long the bot has been online', usage: 'uptime',
    async execute(ctx) {
      await ctx.reply(`⏱️ Online for ${duration(Date.now() - ctx.engine.startedAt)} (${ctx.registry.list.length} commands loaded).`);
    },
  },
  {
    name: 'id', aliases: ['uid'], category: 'System', cooldown: 5,
    description: 'Show your / a tagged user\'s Facebook id and this thread id', usage: 'id [@tag|reply]',
    async execute(ctx) {
      const target = ctx.targetID() || ctx.senderID;
      const u = { id: target, name: target === ctx.senderID ? ctx.user.name : ctx.targetName('them') };
      const img = await cards.renderUserId(u, ctx.threadID);
      if (img) {
        await ctx.replyAttachment(img, `🪪 ${u.name} (${u.id})\n🧵 Thread: ${ctx.threadID}`);
      } else {
        await ctx.reply(`🪪 User id: ${target}\n🧵 Thread id: ${ctx.threadID}\n👤 You: ${ctx.senderID}${target !== ctx.senderID ? ` (target: ${ctx.targetName('them')})` : ''}`);
      }
    },
  },
  {
    name: 'profile', aliases: ['me', 'stats-card'], category: 'System', cooldown: 5,
    description: 'Your player card (canvas image when available)', usage: 'profile',
    async execute(ctx) {
      const text = profileText(ctx);
      let img = null;
      try { img = cards.renderProfile(ctx.user); } catch { img = null; }
      if (img) await ctx.replyAttachment(img, text);
      else await ctx.reply(text);
    },
  },
  {
    name: 'energy', aliases: ['nrj'], category: 'System', cooldown: 3,
    description: 'Your current energy and HP with the regen rate', usage: 'energy',
    async execute(ctx) {
      const u = ctx.user;
      ctx.svc.economy.regen(u); // apply passive regen since last action
      const img = await cards.renderEnergy(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `⚡ Energy: ${Math.floor(u.energy || 0)}/100 • ❤️ HP: ${Math.floor(u.hp || ctx.svc.economy.maxHp(u))}/${ctx.svc.economy.maxHp(u)}`);
      } else {
        const maxHp = ctx.svc.economy.maxHp(u);
        await ctx.reply(
          `⚡ Energy: ${Math.floor(u.energy || 0)}/100 (regens ${ctx.config.tuning.energyRegenPerMin}/min)\n` +
          `❤️ HP: ${Math.floor(u.hp || maxHp)}/${maxHp}\n` +
          `Energy is spent on hunt/fish/mine, battles, jobs and crime. Rest to refill.`
        );
      }
    },
  },
  {
    name: 'skills', aliases: ['skill'], category: 'System', cooldown: 3,
    description: 'Your skill levels (hunt, fish, mine, farm, gta, rpg)', usage: 'skills',
    async execute(ctx) {
      const u = ctx.user;
      const img = await cards.renderSkills(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🎯 Your skills: ${Object.entries(u.skills || {}).map(([s, xp]) => `${s} Lv.${ctx.svc.economy.skillLevel(xp)}`).join(' • ') || 'None yet'}`);
      } else {
        const lines = ['🎯 Your skills:'];
        let any = false;
        for (const [skill, xp] of Object.entries(u.skills || {})) {
          const lvl = ctx.svc.economy.skillLevel(xp);
          lines.push(`  ${skill}: Lv.${lvl} (${(xp || 0).toLocaleString('en-US')} XP)`);
          any = true;
        }
        if (!any) lines.push('  None yet — hunt, fish, mine, farm, do GTA jobs or battle to gain XP.');
        lines.push('💡 Each gathering level gives +1% lucky rare chance (cap 20%).');
        await ctx.reply(lines.join('\n'));
      }
    },
  },
  {
    name: 'bank', aliases: ['balance-bank'], category: 'Economy', cooldown: 3,
    description: 'Bank balance and daily interest', usage: 'bank',
    async execute(ctx) {
      const u = ctx.user;
      const interest = Math.floor((u.bank || 0) * ctx.config.tuning.bankInterestRate);
      const img = await cards.renderBank(ctx.user);
      if (img) {
        await ctx.replyAttachment(img, `🏦 Bank: $${(u.bank || 0).toLocaleString('en-US')} • 💵 Wallet: $${(u.money || 0).toLocaleString('en-US')} • 📈 Interest: $${interest}`);
      } else {
        await ctx.reply(
          `🏦 Bank: $${(u.bank || 0).toLocaleString('en-US')}\n` +
          `💵 Wallet: $${(u.money || 0).toLocaleString('en-US')}\n` +
          `📈 Daily interest (on !daily): $${interest} at ${(ctx.config.tuning.bankInterestRate * 100)}%\n` +
          `Move cash with ${ctx.prefix}deposit <amt> / ${ctx.prefix}withdraw <amt>.`
        );
      }
    },
  },
];
