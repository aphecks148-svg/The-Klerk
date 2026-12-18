'use strict';
const economy = require('./economy');

/**
 * A tiny deterministic stock market. There are four fake companies; each
 * day every price is derived from a seeded hash of (company, date), so the
 * whole server sees the SAME prices all day (no stored market state, no
 * insider advantage beyond watching the board). Buy low, sell high —
 * prices mean-revert around each company's base, with per-company
 * volatility. Holdings and cost basis live on the user doc:
 *   user.stocks = { KLRK: 12 }, user.stockBasis = { KLRK: 1200 }
 */
const COMPANIES = {
  KLRK: { name: 'Klerk Industries', emoji: '🏢', base: 1000, volatility: 0.30 },
  PZZA: { name: 'Pizza Co.', emoji: '🍕', base: 400, volatility: 0.20 },
  GLD: { name: 'Golden Mines', emoji: '⛏️', base: 2500, volatility: 0.40 },
  MOON: { name: 'Lunar Rockets', emoji: '🚀', base: 6000, volatility: 0.55 },
};
const COMMISSION_PCT = 0.02; // 2% fee each way — the market maker's cut (sink)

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
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function priceOn(ticker, dateStr) {
  const c = COMPANIES[ticker];
  if (!c) throw new Error(`Unknown stock "${ticker}". Market: ${Object.keys(COMPANIES).join(', ')}.`);
  const rng = seededRng(hashStr(`${ticker}|${dateStr}`));
  const drift = 1 + (rng() * 2 - 1) * c.volatility; // 0.7..1.3 at vol 0.30
  return Math.max(1, Math.round(c.base * drift));
}

function todayPrices(now = Date.now()) {
  const today = economy.dayString(now);
  const yesterday = economy.dayString(now - 86400000);
  return Object.keys(COMPANIES).map((ticker) => {
    const c = COMPANIES[ticker];
    const price = priceOn(ticker, today);
    const prev = priceOn(ticker, yesterday);
    const changePct = prev ? ((price - prev) / prev) * 100 : 0;
    return { ticker, name: c.name, emoji: c.emoji, base: c.base, price, prev, changePct };
  });
}

function resolveTicker(input) {
  const t = String(input || '').trim().toUpperCase();
  if (COMPANIES[t]) return t;
  const byName = Object.entries(COMPANIES).find(([k, c]) => c.name.toLowerCase() === t.toLowerCase() || k.toLowerCase() === t.toLowerCase());
  if (byName) return byName[0];
  throw new Error(`Unknown stock "${input}". Market: ${Object.keys(COMPANIES).join(', ')}.`);
}

function ensureStocks(user) {
  if (!user.stocks || typeof user.stocks !== 'object') user.stocks = {};
  if (!user.stockBasis || typeof user.stockBasis !== 'object') user.stockBasis = {};
  return user;
}

function buyStock(user, tickerInput, shares, opts = {}) {
  const ticker = resolveTicker(tickerInput);
  const n = economy.assertPositiveInt(shares, 'Shares');
  const now = opts.now != null ? opts.now : Date.now();
  const price = priceOn(ticker, economy.dayString(now));
  const gross = price * n;
  const fee = Math.ceil(gross * COMMISSION_PCT);
  economy.spendMoney(user, gross + fee, `${n} shares of ${ticker}`);
  ensureStocks(user);
  user.stocks[ticker] = (user.stocks[ticker] || 0) + n;
  user.stockBasis[ticker] = (user.stockBasis[ticker] || 0) + gross + fee;
  user.stats.stockBuys = (user.stats.stockBuys || 0) + 1;
  return { ticker, shares: n, price, gross, fee, totalCost: gross + fee, held: user.stocks[ticker], money: user.money };
}

function sellStock(user, tickerInput, shares, opts = {}) {
  const ticker = resolveTicker(tickerInput);
  ensureStocks(user);
  const held = user.stocks[ticker] || 0;
  if (!held) throw new Error(`You hold no ${ticker} shares — see !portfolio.`);
  const n = shares === 'all' ? held : Math.min(held, economy.assertPositiveInt(shares, 'Shares'));
  const now = opts.now != null ? opts.now : Date.now();
  const price = priceOn(ticker, economy.dayString(now));
  const gross = price * n;
  const fee = Math.ceil(gross * COMMISSION_PCT);
  const proceeds = gross - fee;
  economy.addMoney(user, proceeds);
  // Reduce cost basis proportionally; realized P/L is informational.
  const basisShare = n === held ? (user.stockBasis[ticker] || 0) : Math.round(((user.stockBasis[ticker] || 0) * n) / held);
  user.stockBasis[ticker] = Math.max(0, (user.stockBasis[ticker] || 0) - basisShare);
  if (n === held) { delete user.stocks[ticker]; delete user.stockBasis[ticker]; }
  else user.stocks[ticker] = held - n;
  const profit = proceeds - basisShare;
  user.stats.stocksSold = (user.stats.stocksSold || 0) + 1;
  if (profit > 0) user.stats.stockWins = (user.stats.stockWins || 0) + 1;
  return { ticker, shares: n, price, gross, fee, proceeds, profit, heldLeft: user.stocks[ticker] || 0, money: user.money };
}

function portfolio(user, opts = {}) {
  ensureStocks(user);
  const now = opts.now != null ? opts.now : Date.now();
  const date = economy.dayString(now);
  const rows = Object.entries(user.stocks)
    .filter(([, n]) => n > 0)
    .map(([ticker, shares]) => {
      const price = priceOn(ticker, date);
      const value = price * shares;
      const basis = user.stockBasis[ticker] || 0;
      return {
        ticker, name: COMPANIES[ticker].name, emoji: COMPANIES[ticker].emoji,
        shares, price, value, basis, profit: value - basis,
      };
    })
    .sort((a, b) => b.value - a.value);
  const totalValue = rows.reduce((s, r) => s + r.value, 0);
  const totalBasis = rows.reduce((s, r) => s + r.basis, 0);
  return { rows, totalValue, totalBasis, profit: totalValue - totalBasis };
}

module.exports = {
  COMPANIES, COMMISSION_PCT,
  priceOn, todayPrices, resolveTicker, ensureStocks,
  buyStock, sellStock, portfolio,
};
