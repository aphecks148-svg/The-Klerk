'use strict';
const items = require('./items');
const economy = require('./economy');

/**
 * Crates — loot boxes purchased with coins.
 * Each crate tier has a weighted loot table and a coin cost.
 * Opening a crate spends coins and grants 1-3 random items.
 */

/** Crate definitions: { label, emoji, cost (coins), loot: [itemKey, weight, isRare?] } */
const CRATES = {
  wooden: {
    label: 'Wooden Crate', emoji: '🪵', cost: 10,
    desc: 'Basic loot — mostly common items, occasional rare.',
    loot: [
      ['stick', 40], ['berry', 25], ['rock', 20], ['coal', 10],
      ['old_boot', 4], ['rabbit_meat', 1],
      ['deer_antler', 0.5, true], ['diamond', 0.1, true],
    ],
  },
  silver: {
    label: 'Silver Crate', emoji: '🥈', cost: 50,
    desc: 'Better odds — decent chance at rare items.',
    loot: [
      ['iron_ore', 25], ['copper_ore', 20], ['small_fish', 20], ['trout', 15],
      ['salmon', 10], ['venison', 6], ['herb', 3],
      ['silver_ore', 1, true], ['koi', 0.5, true], ['emerald', 0.1, true],
    ],
  },
  gold: {
    label: 'Gold Crate', emoji: '🥇', cost: 200,
    desc: 'High-tier loot — epics and legendaries possible.',
    loot: [
      ['gold_ore', 15], ['diamond', 10], ['golden_fish', 5], ['wolf_pelt', 5],
      ['venison', 3], ['emerald', 2, true], ['crown', 1, true],
    ],
  },
  diamond: {
    label: 'Diamond Crate', emoji: '💎', cost: 1000,
    desc: 'Ultimate loot — best chance at legendary items.',
    loot: [
      ['diamond', 20], ['emerald', 15], ['golden_fish', 10], ['crown', 5],
      ['gold_ore', 3], ['hoodie', 2], ['royal_crown', 0.5, true],
    ],
  },
};

/** Open a crate: spend coins, roll loot, grant items. Returns the result. */
function openCrate(user, type, opts = {}) {
  const rng = opts.rng || Math.random;
  const crate = CRATES[type];
  if (!crate) {
    throw new Error(`Unknown crate "${type}". Crates: ${Object.keys(CRATES).join(', ')}.`);
  }

  economy.spendCoins(user, crate.cost, `opening a ${crate.label}`);

  // Each crate gives 1-3 items: always 1, +1 at 40% chance, +1 more at 15% chance.
  const itemCount = 1 + (rng() < 0.40 ? 1 : 0) + (rng() < 0.15 ? 1 : 0);
  const results = [];

  for (let i = 0; i < itemCount; i += 1) {
    const loot = items.pickWeighted(crate.loot, rng);
    items.addItem(user, loot.item, 1);
    results.push({ item: loot.item, name: items.nameOf(loot.item), rare: loot.rare });
  }

  return { crate, cost: crate.cost, items: results, coinsLeft: user.coins };
}

module.exports = { CRATES, openCrate };
