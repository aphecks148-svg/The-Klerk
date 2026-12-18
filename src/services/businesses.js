'use strict';
const economy = require('./economy');

/**
 * Businesses: buy once with wallet cash, earn passive income every !daily.
 * This is the economy's long-term sink/source pair — big upfront costs
 * (lemonade stand → nightclub) that pay back over ~2 weeks of dailies.
 * Owned keys live on the user doc: user.businesses = ['foodtruck', ...].
 * Income is credited by the services factory right after economy.daily().
 */
const BUSINESSES = {
  lemonade: { label: 'Lemonade Stand', emoji: '🍋', price: 20000, income: 1500 },
  foodtruck: { label: 'Food Truck', emoji: '🚚', price: 100000, income: 7000 },
  carwash: { label: 'Car Wash', emoji: '🚿', price: 400000, income: 25000 },
  nightclub: { label: 'Nightclub', emoji: '🌃', price: 1500000, income: 90000 },
};

function ensureBusinesses(user) {
  if (!Array.isArray(user.businesses)) user.businesses = [];
  return user.businesses;
}

function resolveKey(input) {
  const v = String(input || '').trim().toLowerCase().replace(/\s+/g, '');
  if (BUSINESSES[v]) return v;
  const byLabel = Object.entries(BUSINESSES).find(([k, b]) => k === v || b.label.toLowerCase().replace(/\s+/g, '') === v);
  if (byLabel) return byLabel[0];
  throw new Error(`Unknown business "${input}". Available: ${Object.keys(BUSINESSES).join(', ')}.`);
}

function ownedList(user) {
  return ensureBusinesses(user).map((key) => ({ key, ...BUSINESSES[key] }));
}

function dailyIncome(user) {
  const owned = ownedList(user);
  return {
    total: owned.reduce((s, b) => s + b.income, 0),
    names: owned.map((b) => b.label),
    count: owned.length,
  };
}

function buyBusiness(user, input) {
  const key = resolveKey(input);
  const def = BUSINESSES[key];
  ensureBusinesses(user);
  if (user.businesses.includes(key)) {
    throw new Error(`You already own the ${def.label}! See !business.`);
  }
  economy.spendMoney(user, def.price, `the ${def.label}`);
  user.businesses.push(key);
  user.stats.businessesBought = (user.stats.businessesBought || 0) + 1;
  return { key, ...def, money: user.money, dailyTotal: dailyIncome(user).total };
}

function businessList(user) {
  const owned = new Set(ensureBusinesses(user));
  return {
    all: Object.entries(BUSINESSES).map(([key, b]) => ({
      key, ...b, owned: owned.has(key),
      paybackDays: Math.max(1, Math.round(b.price / b.income)),
    })),
    income: dailyIncome(user),
  };
}

module.exports = { BUSINESSES, ensureBusinesses, resolveKey, ownedList, dailyIncome, buyBusiness, businessList };
