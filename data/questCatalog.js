'use strict';

const { formatMinor } = require('../core/money');

/**
 * Quests & Missions catalog. Quests consume listed inventory requirements and
 * grant cash plus items once per player. Rewards are deliberately smaller than
 * top-end purchases so quests are progression, not a money faucet.
 */
const QUESTS = Object.freeze({
  wood_delivery: Object.freeze({
    id: 'wood_delivery',
    name: 'Wood Delivery',
    description: 'Deliver 5 wood logs to the depot.',
    rewardMinor: 1_000_000, // 10,000 K-Cash
    rewards: [{ itemId: 'wood_log', qty: 1 }],
    requires: [{ itemId: 'wood_log', qty: 5 }],
  }),
  ore_delivery: Object.freeze({
    id: 'ore_delivery',
    name: 'Ore Delivery',
    description: 'Deliver 3 iron ore to the mine office.',
    rewardMinor: 2_000_000, // 20,000 K-Cash
    rewards: [{ itemId: 'iron_ore', qty: 1 }],
    requires: [{ itemId: 'iron_ore', qty: 3 }],
  }),
  crystal_hunt: Object.freeze({
    id: 'crystal_hunt',
    name: 'Crystal Hunt',
    description: 'Bring back 1 crystal shard from the quarry.',
    rewardMinor: 5_000_000, // 50,000 K-Cash
    rewards: [{ itemId: 'crystal_shard', qty: 1 }],
    requires: [{ itemId: 'crystal_shard', qty: 1 }],
  }),
  fuel_run: Object.freeze({
    id: 'fuel_run',
    name: 'Fuel Run',
    description: 'Run 2 fuel cans to the outpost.',
    rewardMinor: 1_000_000, // 10,000 K-Cash
    rewards: [{ itemId: 'fuel_can', qty: 1 }],
    requires: [{ itemId: 'fuel_can', qty: 2 }],
  }),
  relic_seek: Object.freeze({
    id: 'relic_seek',
    name: 'Relic Seek',
    description: 'Bring the ancient relic to the archaeologist.',
    rewardMinor: 25_000_000, // 250,000 K-Cash
    rewards: [{ itemId: 'rare_ore', qty: 1 }],
    requires: [{ itemId: 'ancient_relic', qty: 1 }],
  }),
  pet_loyalty: Object.freeze({
    id: 'pet_loyalty',
    name: 'Pet Loyalty',
    description: 'Deliver 2 pet food to your companion provider.',
    rewardMinor: 500_000, // 5,000 K-Cash
    rewards: [{ itemId: 'pet_food', qty: 1 }],
    requires: [{ itemId: 'pet_food', qty: 2 }],
  }),
});

function getQuest(questId) {
  if (typeof questId !== 'string') return null;
  return QUESTS[questId.trim().toLowerCase()] || null;
}

function listQuests() {
  return Object.values(QUESTS).map((entry) => ({
    id: entry.id,
    name: entry.name,
    description: entry.description,
    rewardMinor: entry.rewardMinor,
    reward: `${formatMinor(entry.rewardMinor)} K-Cash`,
    rewards: entry.rewards,
    requires: entry.requires,
  }));
}

module.exports = { QUESTS, QUEST_IDS: Object.keys(QUESTS), getQuest, listQuests };