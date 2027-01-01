'use strict';

const playerService = require('../services/playerService');
const { formatMoney } = require('./_helpers');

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
];