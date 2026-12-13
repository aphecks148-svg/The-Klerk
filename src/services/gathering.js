'use strict';
const economy = require('./economy');
const items = require('./items');
const tools = require('./tools');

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

  // Main drop, with skill-luck rare re-roll.
  let loot = items.pickWeighted(items.LOOT[kind], rng);
  let lucky = false;
  const luckChance = Math.min(0.2, skillBefore * 0.01);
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
  };
}

module.exports = { KINDS, doGather };
