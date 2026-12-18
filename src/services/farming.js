'use strict';
const economy = require('./economy');
const items = require('./items');
const tools = require('./tools');
const { duration } = require('../core/helpers');

/**
 * Farming: buy seeds with wallet cash, wait real minutes, harvest into the
 * shared inventory, sell with !sell. Plots unlock as the player levels.
 */
const CROPS = {
  carrot: { label: 'Carrot', emoji: '🥕', seed: 100, growMin: 1, yieldQty: 2 },
  potato: { label: 'Potato', emoji: '🥔', seed: 180, growMin: 3, yieldQty: 3 },
  wheat: { label: 'Wheat', emoji: '🌾', seed: 250, growMin: 5, yieldQty: 4 },
  pumpkin: { label: 'Pumpkin', emoji: '🎃', seed: 900, growMin: 15, yieldQty: 2 },
  melon: { label: 'Melon', emoji: '🍈', seed: 3000, growMin: 30, yieldQty: 2 },
  golden_melon: { label: 'Golden Melon', emoji: '✨', seed: 25000, growMin: 60, yieldQty: 1 },
};

const ANIMALS = {
  cow: { label: 'Cow', emoji: '🐄', price: 5000, product: 'milk', productLabel: 'Milk', productPrice: 400, feedCost: 250, produceMin: 60 },
  chicken: { label: 'Chicken', emoji: '🐔', price: 1500, product: 'eggs', productLabel: 'Eggs', productPrice: 150, feedCost: 100, produceMin: 30 },
  sheep: { label: 'Sheep', emoji: '🐑', price: 3000, product: 'wool', productLabel: 'Wool', productPrice: 600, feedCost: 150, produceMin: 90 },
  pig: { label: 'Pig', emoji: '🐖', price: 4000, product: 'truffle', productLabel: 'Truffle', productPrice: 2000, feedCost: 300, produceMin: 120 },
  bee: { label: 'Bee Hive', emoji: '🐝', price: 2000, product: 'honey', productLabel: 'Honey', productPrice: 300, feedCost: 50, produceMin: 45 },
};

const WEATHER = {
  sunny: { label: 'Sunny', emoji: '☀️', growMultiplier: 1.2 },
  rainy: { label: 'Rainy', emoji: '🌧️', growMultiplier: 1.0 },
  drought: { label: 'Drought', emoji: '🏜️', growMultiplier: 0.5 },
  storm: { label: 'Storm', emoji: '⛈️', growMultiplier: 0.8, damageChance: 0.1 },
};

const WEATHER_KEYS = Object.keys(WEATHER);

function maxPlots(user) {
  return Math.min(12, 4 + Math.floor(((user && user.level) || 1) / 5) + ((user && user.farm && user.farm.extraPlots) || 0));
}

function plant(user, cropKey, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const key = String(cropKey || '').trim().toLowerCase();
  const crop = CROPS[key];
  if (!crop) throw new Error(`Unknown crop "${cropKey}". Growable: ${Object.keys(CROPS).join(', ')}.`);
  if (!user.farm) user.farm = { plots: [] };
  if (user.farm.plots.length >= maxPlots(user)) {
    throw new Error(`All ${maxPlots(user)} plots are planted. Harvest with !harvest (level up for more plots).`);
  }
  const have = items.countItem(user, key);
  if (have < 1) throw new Error(`You don't own any ${crop.label} seeds — buy some with ${'!buyseed ' + key}.`);
  items.removeItem(user, key, 1);
  const plot = { crop: key, plantedAt: now, readyAt: now + crop.growMin * 60000 };
  user.farm.plots.push(plot);
  economy.addSkillXp(user, 'farm', 2);
  return plot;
}

function harvest(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  if (!user.farm) user.farm = { plots: [] };
  const ready = user.farm.plots.filter((p) => p.readyAt <= now);
  if (!ready.length) {
    if (!user.farm.plots.length) throw new Error("Nothing planted yet — start with !plant carrot.");
    const nearest = Math.min(...user.farm.plots.map((p) => p.readyAt));
    throw new Error(`Nothing ready yet — your nearest crop is ready in ${duration(nearest - now)}.`);
  }
  const rng = opts.rng || Math.random;
  const hoeBonus = tools.toolBonus(user, 'farm');
  const harvested = [];
  for (const plot of ready) {
    const crop = CROPS[plot.crop];
    let qty = crop.yieldQty;
    let bonus = false;
    if (hoeBonus > 0 && rng() < hoeBonus / 100) { qty += 1; bonus = true; }
    items.addItem(user, plot.crop, qty);
    harvested.push({ crop: plot.crop, label: crop.label, qty, bonus });
  }
  user.farm.plots = user.farm.plots.filter((p) => p.readyAt > now);
  economy.addSkillXp(user, 'farm', ready.length * 6);
  economy.addXP(user, ready.length * 4);
  user.stats.harvests = (user.stats.harvests || 0) + ready.length;
  return { harvested, plotsLeft: user.farm.plots.length };
}

function status(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const plots = ((user.farm && user.farm.plots) || []).map((p) => ({
    crop: p.crop,
    label: (CROPS[p.crop] || {}).label || p.crop,
    emoji: (CROPS[p.crop] || {}).emoji || '🌱',
    ready: p.readyAt <= now,
    remainingMs: Math.max(0, p.readyAt - now),
  }));
  return { plots, maxPlots: maxPlots(user) };
}

function buyLand(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const cost = 10000 + ((user.farm && user.farm.extraPlots) || 0) * 5000;
  if (!user.farm) user.farm = { plots: [], extraPlots: 0 };
  economy.spendMoney(user, cost, 'farm land expansion');
  user.farm.extraPlots = (user.farm.extraPlots || 0) + 1;
  economy.addSkillXp(user, 'farm', 10);
  return { cost, extraPlots: user.farm.extraPlots, maxPlots: maxPlots(user), money: user.money };
}

function buyAnimal(user, animalKey, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const animal = ANIMALS[String(animalKey || '').toLowerCase()];
  if (!animal) throw new Error(`Unknown animal "${animalKey}". For sale: ${Object.keys(ANIMALS).join(', ')}.`);
  if (!user.farm) user.farm = { plots: [], extraPlots: 0 };
  if (!user.farm.animals) user.farm.animals = {};
  const count = (user.farm.animals[animalKey] || 0) + 1;
  if (count > 5) throw new Error(`You can only own 5 ${animal.label}s.`);
  economy.spendMoney(user, animal.price, `the ${animal.label}`);
  user.farm.animals[animalKey] = count;
  user.farm.animals[`${animalKey}_lastFed`] = now;
  economy.addSkillXp(user, 'farm', 5);
  return { animal: animalKey, count, money: user.money };
}

function feedAnimals(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  if (!user.farm || !user.farm.animals) throw new Error("You don't own any animals — buy one with !buyanimal cow|chicken|sheep|pig.");
  const animalKeys = Object.keys(ANIMALS);
  let totalCost = 0;
  let fed = 0;
  for (const key of animalKeys) {
    const count = user.farm.animals[key] || 0;
    if (count <= 0) continue;
    const animal = ANIMALS[key];
    const lastFed = user.farm.animals[`${key}_lastFed`] || now;
    const hungry = (now - lastFed) > animal.produceMin * 60000;
    if (hungry) {
      totalCost += animal.feedCost * count;
      fed += count;
      user.farm.animals[`${key}_lastFed`] = now;
    }
  }
  if (fed <= 0) throw new Error('All your animals are well fed.');
  economy.spendMoney(user, totalCost, 'animal feed');
  return { fed, cost: totalCost, money: user.money };
}

function collectProducts(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const productFilter = opts.product;
  if (!user.farm || !user.farm.animals) throw new Error("You don't own any animals — buy one with !buyanimal cow|chicken|sheep|pig.");
  const animalKeys = Object.keys(ANIMALS);
  let totalValue = 0;
  const collected = [];
  for (const key of animalKeys) {
    const count = user.farm.animals[key] || 0;
    if (count <= 0) continue;
    const animal = ANIMALS[key];
    const lastFed = user.farm.animals[`${key}_lastFed`] || now;
    const lastProduced = user.farm.animals[`${key}_lastProduced`] || now;
    const hungry = (now - lastFed) > animal.produceMin * 60000;
    const ready = (now - lastProduced) > animal.produceMin * 60000;
    if (hungry) continue;
    if (!ready) continue;
    if (productFilter && animal.product !== productFilter) continue;
    const qty = count;
    const value = animal.productPrice * qty;
    items.addItem(user, animal.product, qty);
    totalValue += value;
    user.farm.animals[`${key}_lastProduced`] = now;
    collected.push({ product: animal.product, label: animal.productLabel, qty, value });
  }
  if (!collected.length) throw new Error('Nothing ready to collect — feed your animals with !feedanimals and wait for them to produce.');
  economy.addSkillXp(user, 'farm', collected.length * 3);
  return { collected, totalValue, money: user.money };
}

function weather(opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const rng = opts.rng || Math.random;
  const key = WEATHER_KEYS[Math.floor(rng() * WEATHER_KEYS.length)];
  return { ...WEATHER[key], key };
}

function waterCrop(user, cropKey, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  if (!user.farm || !user.farm.plots.length) throw new Error("You have no crops planted.");
  const key = String(cropKey || '').trim().toLowerCase();
  const plot = user.farm.plots.find((p) => p.crop === key);
  if (!plot) throw new Error(`You have no ${key} planted.`);
  if (plot.readyAt <= now) throw new Error(`That ${key} is already ready to harvest.`);
  const w = weather({ now, rng: opts.rng || Math.random });
  const reduction = Math.floor((plot.readyAt - now) * 0.25 * w.growMultiplier);
  plot.readyAt = Math.max(now, plot.readyAt - reduction);
  economy.addSkillXp(user, 'farm', 1);
  return { crop: key, weather: w.label, readyAt: plot.readyAt, remainingMs: Math.max(0, plot.readyAt - now) };
}

function fertilize(user, cropKey, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  if (!user.farm || !user.farm.plots.length) throw new Error("You have no crops planted.");
  const key = String(cropKey || '').trim().toLowerCase();
  const plot = user.farm.plots.find((p) => p.crop === key);
  if (!plot) throw new Error(`You have no ${key} planted.`);
  if (plot.readyAt <= now) throw new Error(`That ${key} is already ready to harvest.`);
  const cost = 500;
  economy.spendMoney(user, cost, 'fertilizer');
  const bonus = 0.5;
  plot.readyAt = Math.max(now, plot.readyAt - Math.floor((plot.readyAt - now) * bonus));
  economy.addSkillXp(user, 'farm', 2);
  return { crop: key, cost, readyAt: plot.readyAt, remainingMs: Math.max(0, plot.readyAt - now) };
}

function farmStats(user) {
  const plots = ((user.farm && user.farm.plots) || []).length;
  const animals = user.farm && user.farm.animals ? Object.entries(user.farm.animals).filter(([k]) => !k.endsWith('_lastFed') && !k.endsWith('_lastProduced')).reduce((sum, [, v]) => sum + v, 0) : 0;
  const harvests = user.stats.harvests || 0;
  return { plots, maxPlots: maxPlots(user), animals, harvests, level: user.level || 1 };
}

module.exports = { CROPS, ANIMALS, WEATHER, maxPlots, plant, harvest, status, buyLand, buyAnimal, feedAnimals, collectProducts, weather, waterCrop, fertilize, farmStats };
