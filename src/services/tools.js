'use strict';
const economy = require('./economy');

/**
 * Tool upgrades per gathering skill. Each skill has one tool with 4 tiers;
 * higher tiers give a % chance of bonus loot (gathering) or bonus yield
 * (farming hoe). Tools live on the user doc (user.tools) and are bought
 * with the same wallet as everything else — the main cash sink that keeps
 * the faucets (daily/work/crime) honest.
 *
 *   fish -> rod      hunt -> bow      mine -> pickaxe      farm -> hoe
 */
const TOOLS = {
  rod: {
    label: 'Fishing Rod', emoji: '🎣', skill: 'fish',
    effect: (bonus) => `+${bonus}% chance of bonus catch when fishing`,
    tiers: [
      { key: 'basic', label: 'Basic Rod', price: 0, bonus: 0 },
      { key: 'reinforced', label: 'Reinforced Rod', price: 8000, bonus: 5 },
      { key: 'carbon', label: 'Carbon Rod', price: 30000, bonus: 12 },
      { key: 'golden', label: 'Golden Rod', price: 120000, bonus: 25 },
    ],
  },
  bow: {
    label: 'Bow', emoji: '🏹', skill: 'hunt',
    effect: (bonus) => `+${bonus}% chance of bonus loot when hunting`,
    tiers: [
      { key: 'basic', label: 'Wooden Bow', price: 0, bonus: 0 },
      { key: 'reinforced', label: 'Reinforced Bow', price: 8000, bonus: 5 },
      { key: 'carbon', label: 'Carbon Bow', price: 30000, bonus: 12 },
      { key: 'golden', label: 'Golden Bow', price: 120000, bonus: 25 },
    ],
  },
  pickaxe: {
    label: 'Pickaxe', emoji: '⛏️', skill: 'mine',
    effect: (bonus) => `+${bonus}% chance of bonus ore when mining`,
    tiers: [
      { key: 'basic', label: 'Stone Pickaxe', price: 0, bonus: 0 },
      { key: 'reinforced', label: 'Iron Pickaxe', price: 10000, bonus: 5 },
      { key: 'carbon', label: 'Steel Pickaxe', price: 35000, bonus: 12 },
      { key: 'golden', label: 'Golden Pickaxe', price: 150000, bonus: 25 },
    ],
  },
  hoe: {
    label: 'Hoe', emoji: '🌱', skill: 'farm',
    effect: (bonus) => `+${bonus}% chance of +1 bonus crop per plot harvested`,
    tiers: [
      { key: 'basic', label: 'Wooden Hoe', price: 0, bonus: 0 },
      { key: 'reinforced', label: 'Iron Hoe', price: 6000, bonus: 10 },
      { key: 'carbon', label: 'Steel Hoe', price: 25000, bonus: 20 },
      { key: 'golden', label: 'Golden Hoe', price: 100000, bonus: 35 },
    ],
  },
};

const SKILL_TOOLS = { fish: 'rod', hunt: 'bow', mine: 'pickaxe', farm: 'hoe' };

/** Lazily add tool state (older saves have no user.tools). */
function ensureTools(user) {
  if (!user.tools || typeof user.tools !== 'object') user.tools = {};
  for (const key of Object.keys(TOOLS)) {
    const cur = user.tools[key];
    if (!cur || !TOOLS[key].tiers.some((t) => t.key === cur)) user.tools[key] = 'basic';
  }
  return user.tools;
}

function resolveKey(skillOrTool) {
  const v = String(skillOrTool || '').trim().toLowerCase();
  if (TOOLS[v]) return v;
  if (SKILL_TOOLS[v]) return SKILL_TOOLS[v];
  throw new Error(`Unknown tool "${skillOrTool}". Tools: ${Object.keys(TOOLS).join(', ')} (or a skill: fish, hunt, mine, farm).`);
}

function tierIndex(user, key) {
  ensureTools(user);
  return TOOLS[key].tiers.findIndex((t) => t.key === user.tools[key]);
}

function toolOf(user, skillOrTool) {
  const key = resolveKey(skillOrTool);
  const idx = tierIndex(user, key);
  const tier = TOOLS[key].tiers[idx];
  return {
    key,
    label: TOOLS[key].label,
    emoji: TOOLS[key].emoji,
    skill: TOOLS[key].skill,
    tierIndex: idx,
    tierKey: tier.key,
    tierLabel: tier.label,
    bonus: tier.bonus,
    effect: TOOLS[key].effect(tier.bonus),
    next: idx + 1 < TOOLS[key].tiers.length ? TOOLS[key].tiers[idx + 1] : null,
  };
}

/** Bonus % for a skill's tool (0 for basic / unknown skill). */
function toolBonus(user, skill) {
  if (!SKILL_TOOLS[skill]) return 0;
  return toolOf(user, skill).bonus;
}

/** Upgrade to the next tier. Returns before/after info for the reply. */
function upgrade(user, skillOrTool) {
  const key = resolveKey(skillOrTool);
  const idx = tierIndex(user, key);
  const def = TOOLS[key];
  if (idx + 1 >= def.tiers.length) {
    throw new Error(`Your ${def.tiers[idx].label} is already the best ${def.label}!`);
  }
  const next = def.tiers[idx + 1];
  economy.spendMoney(user, next.price, `upgrading to the ${next.label}`);
  user.tools[key] = next.key;
  return {
    key, label: def.label, emoji: def.emoji, skill: def.skill,
    from: def.tiers[idx], to: next, effect: def.effect(next.bonus),
  };
}

function toolList(user) {
  return Object.keys(TOOLS).map((key) => toolOf(user, key));
}

module.exports = { TOOLS, SKILL_TOOLS, ensureTools, resolveKey, toolOf, toolBonus, upgrade, toolList };
