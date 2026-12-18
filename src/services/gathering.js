'use strict';
const economy = require('./economy');
const items = require('./items');
const tools = require('./tools');

const WEATHER_KEYS = ['sunny', 'rainy', 'drought', 'storm'];
const WEATHER = {
  sunny: { label: 'Sunny', emoji: '☀️' },
  rainy: { label: 'Rainy', emoji: '🌧️' },
  drought: { label: 'Drought', emoji: '🏜️' },
  storm: { label: 'Storm', emoji: '⛈️' },
};

/**
 * The three gathering loops — hunt, fish, mine. One function, three loot
 * tables (items.LOOT). Each trip costs energy, grants the matching skill xp
 * (shown on the profile), and drops loot into the shared inventory.
 *
 * Better loot at higher skill (the upgrade curve):
 *  - skill luck: +1% per skill level (cap 20%) to re-roll a common drop
 *    into a rare one;
 *  - tool bonus: your rod/bow/pickaxe tier adds a % chance of a second,
 *    bonus drop (tools.js). Basic tools = 0%, golden = 25%.
 */
const KINDS = {
  hunt: { label: 'Hunting', verb: 'You stalk through the wilds', energy: 10, xp: 10 },
  fish: { label: 'Fishing', verb: 'You cast your line', energy: 10, xp: 10 },
  mine: { label: 'Mining', verb: 'You swing your pickaxe', energy: 12, xp: 12 },
};

function doGather(user, kind, opts = {}) {
  const rng = opts.rng || Math.random;
  const cfg = KINDS[kind];
  if (!cfg) throw new Error(`Unknown activity "${kind}". Try hunt, fish or mine.`);
  economy.spendEnergy(user, cfg.energy, opts);

  const skillBefore = economy.skillLevel((user.skills || {})[kind] || 0);
  const tool = tools.toolOf(user, kind);

  // Weather affects gathering: sunny boosts rare chance, storm cuts it.
  // Picked by hour (deterministic) so it never consumes the action rng.
  const weatherKey = WEATHER_KEYS[Math.floor(((opts && opts.now) || Date.now()) / 3600000) % WEATHER_KEYS.length];
  const weather = WEATHER[weatherKey];
  let weatherLuck = 0;
  if (weatherKey === 'sunny') weatherLuck = 5;
  else if (weatherKey === 'drought') weatherLuck = -5;
  else if (weatherKey === 'storm') weatherLuck = -10;

  // Main drop, with skill-luck rare re-roll.
  let loot = items.pickWeighted(items.LOOT[kind], rng);
  let lucky = false;
  const luckChance = Math.min(0.2, Math.max(0, (skillBefore * 0.01) + (weatherLuck / 100)));
  if (!loot.rare && rng() < luckChance) {
    const reroll = items.pickWeighted(items.LOOT[kind], rng);
    if (reroll.rare) { loot = reroll; lucky = true; }
  }
  items.addItem(user, loot.item, 1);

  // Tool bonus drop.
  let bonusLoot = null;
  if (tool.bonus > 0 && rng() < tool.bonus / 100) {
    const b = items.pickWeighted(items.LOOT[kind], rng);
    items.addItem(user, b.item, 1);
    bonusLoot = { item: b.item, name: items.nameOf(b.item), rare: b.rare };
  }

  const skill = economy.addSkillXp(user, kind, cfg.xp + Math.floor(rng() * 5));
  economy.addXP(user, 3);
  user.stats[kind] = (user.stats[kind] || 0) + 1;
  return {
    kind,
    label: cfg.label,
    item: loot.item,
    name: items.nameOf(loot.item),
    rare: loot.rare,
    lucky,
    bonusLoot,
    tool: { key: tool.key, tierLabel: tool.tierLabel, bonus: tool.bonus },
    sellPrice: items.PRICES[loot.item] || 0,
    skillLevel: skill.level,
    skillGained: skill.gained,
    energyLeft: Math.floor(user.energy || 0),
    weather: { key: weatherKey, label: weather.label, emoji: weather.emoji },
  };
}

module.exports = { KINDS, doGather };
