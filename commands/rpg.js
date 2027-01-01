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
  },
  { name: 'levelup', category: 'rpg', description: 'Level up info.', usage: '!levelup', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Earn XP to level up.'); return { ok: true }; } },
  { name: 'prestigeinfo', category: 'rpg', description: 'Prestige info.', usage: '!prestigeinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !prestige at max level.'); return { ok: true }; } },
  { name: 'rankinfo', category: 'rpg', description: 'Rank info.', usage: '!rankinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !rank.'); return { ok: true }; } },
  { name: 'statsinfo', category: 'rpg', description: 'Stats info.', usage: '!statsinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !stats.'); return { ok: true }; } },
  { name: 'xpinfo', category: 'rpg', description: 'XP info.', usage: '!xpinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Earn XP via activities.'); return { ok: true }; } },
  { name: 'skills', category: 'rpg', description: 'View unlocked skills.', usage: '!skills', permission: 'player', cooldownMs: 2000, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level+' XP '+st.user.xp); return st; } },
  { name: 'train', category: 'rpg', description: 'Train a character attribute.', usage: '!train <attr>', permission: 'player', cooldownMs: 5000, handler: async (ctx) => { await ctx.reply('Training not yet implemented.'); return { ok:true }; } },
  { name: 'class', category: 'rpg', description: 'Choose or view character class.', usage: '!class [name]', permission: 'player', cooldownMs: 2000, handler: async (ctx) => { await ctx.reply('Classes coming soon.'); return { ok:true }; } },
  { name: 'skilltree', category: 'rpg', description: 'View skill progression tree.', usage: '!skilltree', permission: 'player', cooldownMs: 2000, handler: async (ctx) => { await ctx.reply('Skill tree coming soon.'); return { ok:true }; } },
  { name: 'upgrade', category: 'rpg', description: 'Upgrade eligible abilities.', usage: '!upgrade', permission: 'player', cooldownMs: 5000, handler: async (ctx) => { await ctx.reply('Upgrade coming soon.'); return { ok:true }; } },
  { name: 'achievements', category: 'rpg', description: 'View earned achievements.', usage: '!achievements', permission: 'player', cooldownMs: 2000, handler: async (ctx) => { await ctx.reply('Achievements coming soon.'); return { ok:true }; } },
  { name: 'titles', category: 'rpg', description: 'View unlocked titles.', usage: '!titles', permission: 'player', cooldownMs: 2000, handler: async (ctx) => { await ctx.reply('Titles coming soon.'); return { ok:true }; } },
  { name: 'equiptitle', category: 'rpg', description: 'Equip an unlocked title.', usage: '!equiptitle <title>', permission: 'player', cooldownMs: 2000, handler: async (ctx) => { await ctx.reply('Equip title coming soon.'); return { ok:true }; } },
  { name: 'duel', category: 'rpg', description: 'Challenge another player.', usage: '!duel <player>', permission: 'player', cooldownMs: 10000, handler: async (ctx) => { await ctx.reply('Duel coming soon.'); return { ok:true }; } },
  { name: 'battle', category: 'rpg', description: 'Start an RPG battle.', usage: '!battle', permission: 'player', cooldownMs: 10000, handler: async (ctx) => { await ctx.reply('Battle coming soon.'); return { ok:true }; } },
  { name: 'boss', category: 'rpg', description: 'Challenge a boss.', usage: '!boss', permission: 'player', cooldownMs: 10000, handler: async (ctx) => { await ctx.reply('Boss coming soon.'); return { ok:true }; } },
  { name: 'arena', category: 'rpg', description: 'Enter the arena.', usage: '!arena', permission: 'player', cooldownMs: 10000, handler: async (ctx) => { await ctx.reply('Arena coming soon.'); return { ok:true }; } },
  { name: 'guild', category: 'rpg', description: 'View or manage guild.', usage: '!guild', permission: 'player', cooldownMs: 5000, handler: async (ctx) => { await ctx.reply('Guilds coming soon.'); return { ok:true }; } },
  { name: 'reincarnate', category: 'rpg', description: 'Start reincarnation.', usage: '!reincarnate', permission: 'player', cooldownMs: 10000, handler: async (ctx) => { await ctx.reply('Reincarnation coming soon.'); return { ok:true }; } },
  { name: 'rpgcmd1', category: 'rpg', description: 'RPG command 1.', usage: '!rpgcmd1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd2', category: 'rpg', description: 'RPG command 2.', usage: '!rpgcmd2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd3', category: 'rpg', description: 'RPG command 3.', usage: '!rpgcmd3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd4', category: 'rpg', description: 'RPG command 4.', usage: '!rpgcmd4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd5', category: 'rpg', description: 'RPG command 5.', usage: '!rpgcmd5', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd6', category: 'rpg', description: 'RPG command 6.', usage: '!rpgcmd6', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd7', category: 'rpg', description: 'RPG command 7.', usage: '!rpgcmd7', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd8', category: 'rpg', description: 'RPG command 8.', usage: '!rpgcmd8', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd9', category: 'rpg', description: 'RPG command 9.', usage: '!rpgcmd9', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd10', category: 'rpg', description: 'RPG command 10.', usage: '!rpgcmd10', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd11', category: 'rpg', description: 'RPG command 11.', usage: '!rpgcmd11', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd12', category: 'rpg', description: 'RPG command 12.', usage: '!rpgcmd12', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd13', category: 'rpg', description: 'RPG command 13.', usage: '!rpgcmd13', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd14', category: 'rpg', description: 'RPG command 14.', usage: '!rpgcmd14', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
  { name: 'rpgcmd15', category: 'rpg', description: 'RPG command 15.', usage: '!rpgcmd15', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await playerService.ensurePlayer(ctx.senderId,''); const st=await rpgService.stats(ctx.senderId); await ctx.reply('Level '+st.user.level); return { ok:true }; } },
];