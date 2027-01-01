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

function notSupported(feature) {
  return async (ctx) => {
    throw new Error(`${feature} is not supported by the current service set.`);
  };
}

async function tournament(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const games = listGames();
  await ctx.reply(`Available casino games (${games.length}):\n` + games.map((g) => `- ${g.name} (${g.id}): ${g.description}`).join('\n'));
  return { count: games.length };
}

async function gamestats(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const profile = await playerService.getProfile(ctx.senderId);
  await ctx.reply(`Casino stats: wallet ${formatMoney(profile.wallet)} | bank ${formatMoney(profile.bank)}`);
  return { wallet: profile.wallet, bank: profile.bank };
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
  { name: 'blackjack', category: 'casino', description: 'Casino info.', usage: '!casinoinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !casino.'); return { ok: true }; } },
  { name: 'roulette', category: 'casino', description: 'Play casino info.', usage: '!playcasinoinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !playcasino.'); return { ok: true }; } },
  { name: 'slots', category: 'casino', description: 'Betting info.', usage: '!betinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Bet responsibly.'); return { ok: true }; } },
  { name: 'dice', category: 'casino', description: 'Odds info.', usage: '!oddsinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Odds vary by game.'); return { ok: true }; } },
  { name: 'coinflip', category: 'casino', description: 'Jackpot info.', usage: '!jackpotinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Jackpots are random.'); return { ok: true }; } },
  { name: 'poker', category: 'casino', description: 'poker is not supported by the current service set.', usage: '!poker', permission: 'player', cooldownMs: 2000, handler: notSupported('poker') },
  { name: 'mines', category: 'casino', description: 'mines is not supported by the current service set.', usage: '!mines', permission: 'player', cooldownMs: 2000, handler: notSupported('mines') },
  { name: 'crash', category: 'casino', description: 'crash is not supported by the current service set.', usage: '!crash', permission: 'player', cooldownMs: 2000, handler: notSupported('crash') },
  { name: 'lottery', category: 'casino', description: 'lottery is not supported by the current service set.', usage: '!lottery', permission: 'player', cooldownMs: 2000, handler: notSupported('lottery') },
  { name: 'scratch', category: 'casino', description: 'scratch is not supported by the current service set.', usage: '!scratch', permission: 'player', cooldownMs: 2000, handler: notSupported('scratch') },
  { name: 'trivia', category: 'casino', description: 'trivia is not supported by the current service set.', usage: '!trivia', permission: 'player', cooldownMs: 2000, handler: notSupported('trivia') },
  { name: 'riddle', category: 'casino', description: 'riddle is not supported by the current service set.', usage: '!riddle', permission: 'player', cooldownMs: 2000, handler: notSupported('riddle') },
  { name: 'guess', category: 'casino', description: 'guess is not supported by the current service set.', usage: '!guess', permission: 'player', cooldownMs: 2000, handler: notSupported('guess') },
  { name: 'wordgame', category: 'casino', description: 'wordgame is not supported by the current service set.', usage: '!wordgame', permission: 'player', cooldownMs: 2000, handler: notSupported('wordgame') },
  { name: 'tournament', category: 'casino', description: 'tournament real info.', usage: '!tournament', permission: 'player', cooldownMs: 2000, handler: tournament },
  { name: 'jointournament', category: 'casino', description: 'jointournament is not supported by the current service set.', usage: '!jointournament', permission: 'player', cooldownMs: 2000, handler: notSupported('jointournament') },
  { name: 'gamestats', category: 'casino', description: 'gamestats real info.', usage: '!gamestats', permission: 'player', cooldownMs: 2000, handler: gamestats },
  { name: 'streak', category: 'casino', description: 'streak is not supported by the current service set.', usage: '!streak', permission: 'player', cooldownMs: 2000, handler: notSupported('streak') },
];