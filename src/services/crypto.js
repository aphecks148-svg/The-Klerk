'use strict';
const economy = require('./economy');

/**
 * Crypto: high-volatility digital assets. No commission, no shares — just
 * coin amounts. Prices are seeded per-day like stocks but swing harder,
 * so gains (and losses) come faster. Holdings live on the user doc:
 *   user.crypto = { BTC: 0.5, ETH: 2.0 }
 */
const COINS = {
  BTC: { name: 'Bitcoin',   emoji: '₿', base: 40000, volatility: 0.60 },
  ETH: { name: 'Ethereum',  emoji: '⟡', base:  2500, volatility: 0.50 },
  DOGE:{ name: 'Dogecoin',  emoji: '🐕', base:     0.3, volatility: 0.80 },
  SOL: { name: 'Solana',    emoji: '◐', base:    120, volatility: 0.70 },
};

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (a >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function priceOn(coinId, dateStr) {
  const c = COINS[coinId];
  if (!c) throw new Error(`Unknown coin "${coinId}". Market: ${Object.keys(COINS).join(', ')}.`);
  const rng = seededRng(hashStr(`${coinId}|${dateStr}`));
  const drift = 1 + (rng() * 2 - 1) * c.volatility; // big swings
  return Math.max(0.0001, c.base * drift);
}

function todayPrices(now = Date.now()) {
  const today = economy.dayString(now);
  const yesterday = economy.dayString(now - 86400000);
  return Object.keys(COINS).map((coinId) => {
    const c = COINS[coinId];
    const price = priceOn(coinId, today);
    const prev = priceOn(coinId, yesterday);
    const changePct = prev ? ((price - prev) / prev) * 100 : 0;
    return { coinId, name: c.name, emoji: c.emoji, base: c.base, price, prev, changePct };
  });
}

function resolveCoin(input) {
  const c = String(input || '').trim().toUpperCase();
  if (COINS[c]) return c;
  const byName = Object.entries(COINS).find(([k, coin]) => coin.name.toLowerCase() === c.toLowerCase() || k.toLowerCase() === c.toLowerCase());
  if (byName) return byName[0];
  throw new Error(`Unknown coin "${input}". Market: ${Object.keys(COINS).join(', ')}.`);
}

function ensureCrypto(user) {
  if (!user.crypto || typeof user.crypto !== 'object') user.crypto = {};
  return user;
}

function buyCrypto(user, coinIdInput, amountUsd, opts = {}) {
  const coinId = resolveCoin(coinIdInput);
  const usd = economy.assertPositiveInt(amountUsd, 'USD amount');
  const now = opts.now != null ? opts.now : Date.now();
  const price = priceOn(coinId, economy.dayString(now));
  const coins = usd / price;
  economy.spendMoney(user, usd, `${usd} USD of ${coinId}`);
  ensureCrypto(user);
  user.crypto[coinId] = (user.crypto[coinId] || 0) + coins;
  user.stats.cryptoBuys = (user.stats.cryptoBuys || 0) + 1;
  return { coinId, coins, price, spent: usd, held: user.crypto[coinId], money: user.money };
}

function sellCrypto(user, coinIdInput, amountUsdOrAll, opts = {}) {
  const coinId = resolveCoin(coinIdInput);
  ensureCrypto(user);
  const held = user.crypto[coinId] || 0;
  if (!held) throw new Error(`You hold no ${coinId} — see !cryptoportfolio.`);
  const now = opts.now != null ? opts.now : Date.now();
  const price = priceOn(coinId, economy.dayString(now));
  let coins;
  if (String(amountUsdOrAll).toLowerCase() === 'all') {
    coins = held;
  } else {
    const usd = economy.assertPositiveInt(amountUsdOrAll, 'USD amount');
    coins = Math.min(held, usd / price);
  }
  const proceeds = coins * price;
  economy.addMoney(user, proceeds);
  if (coins >= held) { delete user.crypto[coinId]; }
  else user.crypto[coinId] = held - coins;
  user.stats.cryptoSells = (user.stats.cryptoSells || 0) + 1;
  return { coinId, coins, price, proceeds, heldLeft: user.crypto[coinId] || 0, money: user.money };
}

function cryptoPortfolio(user, opts = {}) {
  ensureCrypto(user);
  const now = opts.now != null ? opts.now : Date.now();
  const date = economy.dayString(now);
  const rows = Object.entries(user.crypto)
    .filter(([, n]) => n > 0)
    .map(([coinId, coins]) => {
      const price = priceOn(coinId, date);
      const value = price * coins;
      return { coinId, name: COINS[coinId].name, emoji: COINS[coinId].emoji, coins, price, value };
    })
    .sort((a, b) => b.value - a.value);
  const totalValue = rows.reduce((s, r) => s + r.value, 0);
  return { rows, totalValue };
}

module.exports = { COINS, priceOn, todayPrices, resolveCoin, ensureCrypto, buyCrypto, sellCrypto, cryptoPortfolio };
