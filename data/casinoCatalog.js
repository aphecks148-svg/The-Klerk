'use strict';

/**
 * Casino & Games catalog. Each spin is exactly one d100 roll. Payouts are
 * profit on top of the returned stake, so the house edge is built into the
 * multipliers (lucky seven 35x at 1%, coin flip/high-low 1.9x at 50%).
 */
const GAMES = Object.freeze({
  lucky_seven: Object.freeze({
    id: 'lucky_seven',
    name: 'Lucky Seven',
    description: 'Roll 7 for a 35x profit.',
    win: (roll) => roll === 7,
    multiplier: 35,
    winChance: '1%',
  }),
  coin_flip: Object.freeze({
    id: 'coin_flip',
    name: 'Coin Flip',
    description: 'Roll 50-100 for a 1.9x profit.',
    win: (roll) => roll >= 50,
    multiplier: 1.9,
    winChance: '50%',
  }),
  high_low: Object.freeze({
    id: 'high_low',
    name: 'High Low',
    description: 'Roll 1-50 for a 1.9x profit.',
    win: (roll) => roll <= 50,
    multiplier: 1.9,
    winChance: '50%',
  }),
});

function getGame(gameId) {
  if (typeof gameId !== 'string') return null;
  return GAMES[gameId.trim().toLowerCase()] || null;
}

function listGames() {
  return Object.values(GAMES).map((entry) => ({
    id: entry.id,
    name: entry.name,
    description: entry.description,
    multiplier: entry.multiplier,
    winChance: entry.winChance,
  }));
}

module.exports = { GAMES, GAME_IDS: Object.keys(GAMES), getGame, listGames };