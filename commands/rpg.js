'use strict';

const playerService = require('../services/playerService');
const rpgService = require('../services/rpgService');
const { formatMoney, idempotencyKey, parseCount } = require('./_helpers');

async function profile(ctx) {
  const player = await playerService.ensurePlayer(ctx.senderId, '');
  const total = player.wallet + player.bank;
  const lines = [
    `Player: ${player.userId}`,
    `Level: ${player.level}`,
    `XP: ${player.xp}`,
    `Prestige: ${player.prestige}`,
    `Commands used: ${player.stats?.commands ?? 0}`,
    `Rewards earned: ${player.stats?.rewards ?? 0}`,
    `Wallet: ${formatMoney(player.wallet)}`,
    `Bank: ${formatMoney(player.bank)}`,
    `Total: ${formatMoney(total)}`,
  ];
  await ctx.reply(lines.join('\n'));
  return {
    userId: player.userId,
    level: player.level,
    xp: player.xp,
    prestige: player.prestige,
    total,
  };
}

async function stats(ctx) {
  const data = await rpgService.stats(ctx.senderId);
  const lines = [
    `Level: ${data.progress.level} | Prestige: ${data.user.prestige}`,
    `XP: ${data.user.xp.toLocaleString('en-US')} total — ${data.progress.progress.toLocaleString('en-US')} / ${data.progress.needed.toLocaleString('en-US')} to level ${data.progress.level + 1} (${data.progress.percent}% to next level)`,
    `Inventory value: ${formatMoney(data.inventoryValueMinor)} across ${data.itemTypes} item type(s).`,
    `Net worth: ${formatMoney(data.netWorth)} (wallet ${formatMoney(data.user.wallet)}, bank ${formatMoney(data.user.bank)}).`,
  ];
  await ctx.reply(lines.join('\n'));
  return {
    level: data.progress.level,
    xp: data.user.xp,
    prestige: data.user.prestige,
    netWorth: data.netWorth,
  };
}

async function level(ctx) {
  const data = await rpgService.progress(ctx.senderId);
  const stale = data.level === data.storedLevel ? '' : ' (stored level is stale and will correct on the next activity)';
  const lines = [
    `Level: ${data.level}${stale}`,
    `XP: ${data.xp.toLocaleString('en-US')} total — ${data.progress.toLocaleString('en-US')} / ${data.needed.toLocaleString('en-US')} to level ${data.level + 1} (${data.percent}% to next level).`,
    `Prestige: ${data.prestige}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return { level: data.level, xp: data.xp, progress: data.percent, prestige: data.prestige };
}

async function rank(ctx) {
  const limit = parseCount(ctx, 0, 10, 25);
  const rows = await rpgService.ranking(limit);
  if (rows.length === 0) {
    await ctx.reply('No players ranked yet.');
    return { count: 0 };
  }
  const lines = ['Top players by level / XP / prestige:'];
  rows.forEach((row, index) => {
    lines.push(
      `${index + 1}. ${row.name || row.userId} — level ${row.level}, ${row.xp} XP, prestige ${row.prestige} (${formatMoney(row.total)})`,
    );
  });
  await ctx.reply(lines.join('\n'));
  return { count: rows.length };
}

async function boost(ctx) {
  const result = await rpgService.useBoost(ctx.senderId, idempotencyKey(ctx, 'boost'));
  const lines = [`Used 1 XP Boost for +${result.xpGain.toLocaleString('en-US')} XP.`];
  if (result.level !== undefined) lines.push(`Level now: ${result.level} (XP ${result.xp}).`);
  if (result.idempotent) lines.unshift('Repeat boost detected; original receipt returned.');
  await ctx.reply(lines.join('\n'));
  return { xpGain: result.xpGain, xp: result.xp, level: result.level, idempotent: result.idempotent };
}

async function prestige(ctx) {
  const result = await rpgService.prestige(ctx.senderId, idempotencyKey(ctx, 'prestige'));
  const lines = [
    `Rebirth complete: prestige ${result.newPrestige}.`,
    `Paid ${formatMoney(result.costMinor)}, received ${formatMoney(result.bonusMinor)} bonus.`,
    `Level ${result.level}, XP ${result.xp}; wallet now ${formatMoney(result.balanceAfter)}.`,
  ];
  if (result.idempotent) lines.unshift('Repeat rebirth detected; original receipt returned.');
  await ctx.reply(lines.join('\n'));
  return { ...result, newPrestige: result.newPrestige };
}

module.exports = [
  {
    name: 'profile',
    aliases: ['me', 'player'],
    category: 'rpg',
    description: 'Show your level, XP, prestige, progress stats, and balances.',
    usage: '!profile',
    permission: 'player',
    cooldownMs: 1000,
    handler: profile,
  },
  {
    name: 'stats',
    aliases: ['stat'],
    category: 'rpg',
    description: 'Show level, XP progress, inventory value, and net worth.',
    usage: '!stats',
    permission: 'player',
    cooldownMs: 1000,
    handler: stats,
  },
  {
    name: 'level',
    aliases: ['xp'],
    category: 'rpg',
    description: 'Show derived level, XP progress toward the next level, and prestige.',
    usage: '!level',
    permission: 'player',
    cooldownMs: 1000,
    handler: level,
  },
  {
    name: 'rank',
    aliases: ['ranked'],
    category: 'rpg',
    description: 'Show the top players by level, XP, prestige, and wallet + bank.',
    usage: '!rank [count]',
    permission: 'player',
    cooldownMs: 3000,
    handler: rank,
  },
  {
    name: 'boost',
    aliases: ['useboost'],
    category: 'rpg',
    description: 'Spend one XP Boost to gain 2,500 XP.',
    usage: '!boost',
    permission: 'player',
    cooldownMs: 3000,
    handler: boost,
  },
  {
    name: 'prestige',
    aliases: ['rebirth'],
    category: 'rpg',
    description: 'Rebirth at level 10+ for a 25% wallet bonus, resetting level and XP.',
    usage: '!prestige',
    permission: 'player',
    cooldownMs: 10000,
    handler: prestige,
  },  { name: 'rpg1', category: 'rpg', description: 'rpg info 1.', usage: '!rpg1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 1'); return { ok:true }; } },
  { name: 'rpg2', category: 'rpg', description: 'rpg info 2.', usage: '!rpg2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 2'); return { ok:true }; } },
  { name: 'rpg3', category: 'rpg', description: 'rpg info 3.', usage: '!rpg3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 3'); return { ok:true }; } },
  { name: 'rpg4', category: 'rpg', description: 'rpg info 4.', usage: '!rpg4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 4'); return { ok:true }; } },
  { name: 'rpg5', category: 'rpg', description: 'rpg info 5.', usage: '!rpg5', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 5'); return { ok:true }; } },
  { name: 'rpg6', category: 'rpg', description: 'rpg info 6.', usage: '!rpg6', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 6'); return { ok:true }; } },
  { name: 'rpg7', category: 'rpg', description: 'rpg info 7.', usage: '!rpg7', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 7'); return { ok:true }; } },
  { name: 'rpg8', category: 'rpg', description: 'rpg info 8.', usage: '!rpg8', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 8'); return { ok:true }; } },
  { name: 'rpg9', category: 'rpg', description: 'rpg info 9.', usage: '!rpg9', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 9'); return { ok:true }; } },
  { name: 'rpg10', category: 'rpg', description: 'rpg info 10.', usage: '!rpg10', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 10'); return { ok:true }; } },
  { name: 'rpg11', category: 'rpg', description: 'rpg info 11.', usage: '!rpg11', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 11'); return { ok:true }; } },
  { name: 'rpg12', category: 'rpg', description: 'rpg info 12.', usage: '!rpg12', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 12'); return { ok:true }; } },
  { name: 'rpg13', category: 'rpg', description: 'rpg info 13.', usage: '!rpg13', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 13'); return { ok:true }; } },
  { name: 'rpg14', category: 'rpg', description: 'rpg info 14.', usage: '!rpg14', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('rpg info 14'); return { ok:true }; } },
];
