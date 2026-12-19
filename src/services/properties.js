'use strict';
const economy = require('./economy');

/**
 * Properties: buy once with wallet cash, earn passive rent every !daily.
 * Real estate investments — house → apartment → office → mall → hotel.
 * Big upfront costs that pay back over weeks of dailies.
 * Owned keys live on the user doc: user.properties = ['house', ...].
 */
const PROPERTIES = {
  house:   { label: 'Suburban House',   emoji: '🏠', price:  150000, income:  5000 },
  apt:     { label: 'Apartment Block',  emoji: '🏢', price:  500000, income: 20000 },
  office:  { label: 'Office Building',  emoji: '🏬', price: 2000000, income: 80000 },
  mall:    { label: 'Shopping Mall',    emoji: '🏪', price: 8000000, income: 300000 },
  hotel:   { label: 'Luxury Hotel',     emoji: '🏨', price:25000000, income: 900000 },
};

function ensureProperties(user) {
  if (!Array.isArray(user.properties)) user.properties = [];
  return user.properties;
}

function resolveKey(input) {
  const v = String(input || '').trim().toLowerCase().replace(/\s+/g, '');
  if (PROPERTIES[v]) return v;
  const byLabel = Object.entries(PROPERTIES).find(([k, p]) => k === v || p.label.toLowerCase().replace(/\s+/g, '') === v);
  if (byLabel) return byLabel[0];
  throw new Error(`Unknown property "${input}". Available: ${Object.keys(PROPERTIES).join(', ')}.`);
}

function ownedList(user) {
  return ensureProperties(user).map((key) => ({ key, ...PROPERTIES[key] }));
}

function dailyRent(user) {
  const owned = ownedList(user);
  return {
    total: owned.reduce((s, p) => s + p.income, 0),
    names: owned.map((p) => p.label),
    count: owned.length,
  };
}

function buyProperty(user, input) {
  const key = resolveKey(input);
  const def = PROPERTIES[key];
  ensureProperties(user);
  if (user.properties.includes(key)) {
    throw new Error(`You already own the ${def.label}! See !property.`);
  }
  economy.spendMoney(user, def.price, `the ${def.label}`);
  user.properties.push(key);
  user.stats.propertiesBought = (user.stats.propertiesBought || 0) + 1;
  return { key, ...def, money: user.money, dailyTotal: dailyRent(user).total };
}

function propertyList(user) {
  const owned = new Set(ensureProperties(user));
  return {
    all: Object.entries(PROPERTIES).map(([key, p]) => ({
      key, ...p, owned: owned.has(key),
      paybackDays: Math.max(1, Math.round(p.price / p.income)),
    })),
    rent: dailyRent(user),
  };
}

module.exports = { PROPERTIES, ensureProperties, resolveKey, ownedList, dailyRent, buyProperty, propertyList };
