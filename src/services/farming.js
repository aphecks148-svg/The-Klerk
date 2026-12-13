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
  carrot: { label: 'Carrot', emoji: '🥕', seed: 10, growMin: 1, yieldQty: 2 },
  potato: { label: 'Potato', emoji: '🥔', seed: 18, growMin: 3, yieldQty: 3 },
  wheat: { label: 'Wheat', emoji: '🌾', seed: 25, growMin: 5, yieldQty: 4 },
  pumpkin: { label: 'Pumpkin', emoji: '🎃', seed: 90, growMin: 15, yieldQty: 2 },
  melon: { label: 'Melon', emoji: '🍈', seed: 300, growMin: 30, yieldQty: 2 },
  golden_melon: { label: 'Golden Melon', emoji: '✨', seed: 2500, growMin: 60, yieldQty: 1 },
};

function maxPlots(user) {
  return Math.min(8, 4 + Math.floor(((user && user.level) || 1) / 5));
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
  economy.spendMoney(user, crop.seed, `${crop.label} seeds`);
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

module.exports = { CROPS, maxPlots, plant, harvest, status };
