'use strict';
const economy = require('./economy');
const items = require('./items');

/**
 * The three gathering loops — hunt, fish, mine. One function, three loot
 * tables (items.LOOT). Each trip costs energy, grants the matching skill xp
 * (which levels up and is shown on the profile), and drops loot straight
 * into the shared inventory to sell with !sell / !sellall.
 */
const KINDS = {
  hunt: { label: 'Hunting', verb: 'You stalk through the wilds', energy: 10, xp: 10 },
  fish: { label: 'Fishing', verb: 'You cast your line', energy: 10, xp: 10 },
  mine: { label: 'Mining', verb: 'You swing your pickaxe', energy: 12, xp: 12 },
};

function doGather(user, kind, opts = {}) {
  const cfg = KINDS[kind];
  if (!cfg) throw new Error(`Unknown activity "${kind}". Try hunt, fish or mine.`);
  economy.spendEnergy(user, cfg.energy, opts);
  const loot = items.rollLoot(user, kind, opts);
  const skill = economy.addSkillXp(user, kind, cfg.xp + Math.floor((opts.rng || Math.random)() * 5));
  economy.addXP(user, 3);
  user.stats[kind] = (user.stats[kind] || 0) + 1;
  return {
    kind,
    label: cfg.label,
    item: loot.item,
    name: items.nameOf(loot.item),
    rare: loot.rare,
    sellPrice: items.PRICES[loot.item] || 0,
    skillLevel: skill.level,
    skillGained: skill.gained,
    energyLeft: Math.floor(user.energy || 0),
  };
}

module.exports = { KINDS, doGather };
