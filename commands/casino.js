'use strict';

const playerService = require('../services/playerService');
const casinoService = require('../services/casinoService');
const { listGames } = require('../data/casinoCatalog');
const { requireArg, idempotencyKey, parseAmount, formatMoney } = require('./_helpers');

async function list(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const games = listGames();
  const profile = await playerService.getProfile(ctx.senderId);
  const lines = ['Casino & Games (one roll per spin):', `Wallet: ${formatMoney(profile.wallet)}`, ''];
  for (const game of games) {
    lines.push(`!playcasino ${game.id} <bet> — ${game.name} — ${game.description}`);
  }
  lines.push('', 'Bets use K-Cash amounts like 100, 10k, or 1m.');
  await ctx.reply(lines.join('\n'));
  return { games: games.length };
}

async function play(ctx) {
  const gameId = requireArg(ctx, 0, 'gameId').toLowerCase();
  const betMinor = parseAmount(ctx, 1);
  const result = await casinoService.playCasino(ctx.senderId, gameId, betMinor, idempotencyKey(ctx, 'playcasino'));
  const lines = [
    `${result.idempotent ? 'Repeat spin detected; original receipt returned (no double payout).' : 'Spin complete.'}`,
    `${result.gameId}: roll ${result.roll}${result.win ? ' — WIN' : ' — LOSE'}`,
    `Bet ${formatMoney(result.betMinor)}, profit ${formatMoney(result.profitMinor)}.`,
    `Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

module.exports = [
  {
    name: 'casino',
    aliases: ['games'],
    category: 'casino',
    description: 'Show casino games, odds, and your wallet balance.',
    usage: '!casino',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'playcasino',
    aliases: ['spin'],
    category: 'casino',
    description: 'Place one bet on a casino game with one d100 roll.',
    usage: '!playcasino <gameId> <bet>',
    permission: 'player',
    cooldownMs: 2000,
    handler: play,
  },
  { name: 'casinoinfo', category: 'casino', description: 'Casino info.', usage: '!casinoinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !casino.'); return { ok: true }; } },
  { name: 'playcasinoinfo', category: 'casino', description: 'Play casino info.', usage: '!playcasinoinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !playcasino.'); return { ok: true }; } },
  { name: 'betinfo', category: 'casino', description: 'Betting info.', usage: '!betinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Bet responsibly.'); return { ok: true }; } },
  { name: 'oddsinfo', category: 'casino', description: 'Odds info.', usage: '!oddsinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Odds vary by game.'); return { ok: true }; } },
  { name: 'jackpotinfo', category: 'casino', description: 'Jackpot info.', usage: '!jackpotinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Jackpots are random.'); return { ok: true }; } },
];