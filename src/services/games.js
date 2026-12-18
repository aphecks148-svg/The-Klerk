'use strict';
const economy = require('./economy');

/**
 * Casino games. Every game stakes through economy.spendMoney (so a bet can
 * never exceed the wallet) and pays through addMoney. Pure functions of
 * (user, bet, choice, rng) — the command layer only formats the result.
 */
const MAX_BET = 10000000;

function stake(user, bet) {
  const n = economy.assertPositiveInt(bet, 'Bet');
  if (n > MAX_BET) throw new Error(`Max bet is $${MAX_BET.toLocaleString('en-US')}.`);
  economy.spendMoney(user, n, 'your bet');
  return n;
}

const SLOT_SYMBOLS = [
  { emoji: '7️⃣', weight: 1, mult: 25 },
  { emoji: '💎', weight: 2, mult: 15 },
  { emoji: '🍋', weight: 4, mult: 8 },
  { emoji: '🍒', weight: 6, mult: 5 },
  { emoji: '⭐', weight: 8, mult: 3 },
];

function pickSymbol(rng) {
  const total = SLOT_SYMBOLS.reduce((s, x) => s + x.weight, 0);
  let roll = rng() * total;
  for (const s of SLOT_SYMBOLS) { roll -= s.weight; if (roll < 0) return s; }
  return SLOT_SYMBOLS[SLOT_SYMBOLS.length - 1];
}

function slots(user, bet, opts = {}) {
  const rng = opts.rng || Math.random;
  const amount = stake(user, bet);
  const reels = [pickSymbol(rng), pickSymbol(rng), pickSymbol(rng)];
  let payout = 0;
  let kind = 'lose';
  if (reels[0].emoji === reels[1].emoji && reels[1].emoji === reels[2].emoji) {
    payout = amount * reels[0].mult;
    kind = 'jackpot';
  } else if (reels[0].emoji === reels[1].emoji || reels[1].emoji === reels[2].emoji || reels[0].emoji === reels[2].emoji) {
    payout = Math.floor(amount * 1.1);
    kind = 'pair';
  }
  if (payout) economy.addMoney(user, payout);
  user.stats.slots = (user.stats.slots || 0) + 1;
  if (payout > amount) user.stats.gambleWins = (user.stats.gambleWins || 0) + 1;
  return { bet: amount, reels: reels.map((r) => r.emoji), payout, kind, net: payout - amount, money: user.money };
}

function dice(user, bet, guess, opts = {}) {
  const rng = opts.rng || Math.random;
  const g = Math.floor(Number(guess));
  if (!Number.isFinite(g) || g < 1 || g > 6) throw new Error('Guess a number from 1 to 6 — correct guesses pay 5x.');
  const amount = stake(user, bet);
  const roll = 1 + Math.floor(rng() * 6);
  const payout = roll === g ? amount * 5 : 0;
  if (payout) economy.addMoney(user, payout);
  user.stats.dice = (user.stats.dice || 0) + 1;
  return { bet: amount, guess: g, roll, payout, win: payout > 0, money: user.money };
}

function coinflip(user, bet, choice, opts = {}) {
  const rng = opts.rng || Math.random;
  const c = String(choice || '').toLowerCase();
  if (c !== 'heads' && c !== 'tails') throw new Error('Pick heads or tails.');
  const amount = stake(user, bet);
  const result = rng() < 0.5 ? 'heads' : 'tails';
  const win = result === c;
  const payout = win ? amount * 2 : 0;
  if (payout) economy.addMoney(user, payout);
  user.stats.coinflips = (user.stats.coinflips || 0) + 1;
  return { bet: amount, choice: c, result, win, payout, money: user.money };
}

const RPS_CHOICES = ['rock', 'paper', 'scissors'];
const RPS_BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };

function rps(user, bet, choice, opts = {}) {
  const rng = opts.rng || Math.random;
  const you = String(choice || '').toLowerCase();
  if (!RPS_CHOICES.includes(you)) throw new Error(`Pick rock, paper or scissors.`);
  const amount = stake(user, bet);
  const computer = RPS_CHOICES[Math.floor(rng() * 3) % 3];
  let result = 'draw';
  let payout = amount; // stake back on a draw
  if (RPS_BEATS[you] === computer) { result = 'win'; payout = amount * 2; }
  else if (RPS_BEATS[computer] === you) { result = 'lose'; payout = 0; }
  if (payout) economy.addMoney(user, payout);
  user.stats.rps = (user.stats.rps || 0) + 1;
  return { bet: amount, you, computer, result, payout, money: user.money };
}

module.exports = { MAX_BET, SLOT_SYMBOLS, slots, dice, coinflip, rps, RPS_CHOICES };
