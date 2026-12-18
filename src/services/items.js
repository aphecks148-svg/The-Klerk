'use strict';
const economy = require('./economy');

/**
 * Items, prices and loot tables — the economy's other half.
 * PRICES is the single sell-price list for everything farming, hunting,
 * fishing and mining can produce. LOOT tables are weighted
 * [itemKey, weight, isRare?].
 */
const PRICES = {
  // farming
  carrot: 80, potato: 100, wheat: 120, pumpkin: 350, melon: 1200, golden_melon: 9000,
  // fishing
  old_boot: 20, small_fish: 120, trout: 300, salmon: 450, koi: 1400, golden_fish: 6000,
  // hunting
  stick: 10, berry: 60, rabbit_meat: 200, venison: 320, boar_hide: 450, deer_antler: 950, wolf_pelt: 1600,
  // mining
  rock: 20, coal: 120, iron_ore: 200, copper_ore: 280, silver_ore: 650, gold_ore: 1300, diamond: 6500, emerald: 9500,
  // misc / shop
  pet_food: 100, herb: 180, honey: 400, potion: 1000,
  // pet supplies (buy prices in pets.PET_ITEMS)
  water: 20, ball: 300, bone: 400, medicine: 250, hat: 1000, bowtie: 800, crown: 7000, hoodie: 1200,
};

const ITEM_NAMES = {
  carrot: 'Carrot', potato: 'Potato', wheat: 'Wheat', pumpkin: 'Pumpkin', melon: 'Melon', golden_melon: 'Golden Melon',
  old_boot: 'Old Boot', small_fish: 'Small Fish', trout: 'Trout', salmon: 'Salmon', koi: 'Koi', golden_fish: 'Golden Fish',
  stick: 'Stick', berry: 'Berries', rabbit_meat: 'Rabbit Meat', venison: 'Venison', boar_hide: 'Boar Hide',
  deer_antler: 'Deer Antler', wolf_pelt: 'Wolf Pelt',
  rock: 'Rock', coal: 'Coal', iron_ore: 'Iron Ore', copper_ore: 'Copper Ore', silver_ore: 'Silver Ore',
  gold_ore: 'Gold Ore', diamond: 'Diamond', emerald: 'Emerald',
  pet_food: 'Pet Food', herb: 'Herb', honey: 'Honey',
  water: 'Water', ball: 'Toy Ball', bone: 'Toy Bone', medicine: 'Pet Medicine',
  hat: 'Tiny Hat', bowtie: 'Bowtie', crown: 'Royal Crown', hoodie: 'Hoodie',
};

const LOOT = {
  hunt: [
    ['stick', 18], ['berry', 26], ['rabbit_meat', 22], ['venison', 14], ['herb', 10],
    ['boar_hide', 6], ['deer_antler', 3, true], ['wolf_pelt', 1, true],
  ],
  fish: [
    ['old_boot', 10], ['small_fish', 34], ['trout', 26], ['salmon', 16], ['honey', 5],
    ['koi', 3, true], ['golden_fish', 1, true],
  ],
  mine: [
    ['rock', 22], ['coal', 26], ['iron_ore', 20,], ['copper_ore', 14], ['silver_ore', 8],
    ['gold_ore', 4, true], ['diamond', 2, true], ['emerald', 1, true],
  ],
};

function nameOf(item) {
  return ITEM_NAMES[item] || String(item).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function countItem(user, item) {
  return (user.inventory && user.inventory[item]) || 0;
}

function addItem(user, item, qty = 1) {
  const n = economy.assertPositiveInt(qty, 'Quantity');
  if (!user.inventory) user.inventory = {};
  user.inventory[item] = (user.inventory[item] || 0) + n;
  return user.inventory[item];
}

function removeItem(user, item, qty = 1) {
  const n = economy.assertPositiveInt(qty, 'Quantity');
  const have = countItem(user, item);
  if (have < n) throw new Error(`You don't have ${n} x ${nameOf(item)} (you have ${have}).`);
  if (have === n) delete user.inventory[item];
  else user.inventory[item] = have - n;
  return countItem(user, item);
}

function sellPrice(item) {
  if (!(item in PRICES)) throw new Error(`I don't know what ${nameOf(item)} is worth — check !inventory for sellable items.`);
  return PRICES[item];
}

/** Sell some (or, with qty 'all', every) of one item. Returns the receipt. */
function sellItem(user, item, qty = 1) {
  const owned = countItem(user, item);
  if (!owned) throw new Error(`You have no ${nameOf(item)} to sell.`);
  const price = sellPrice(item);
  const n = qty === 'all' ? owned : Math.min(owned, economy.assertPositiveInt(qty, 'Quantity'));
  removeItem(user, item, n);
  const total = price * n;
  economy.addMoney(user, total);
  return { item, qty: n, unitPrice: price, total, money: user.money };
}

function sellAll(user) {
  const lines = [];
  let total = 0;
  for (const item of Object.keys(user.inventory || {})) {
    if (!(item in PRICES)) continue;
    const r = sellItem(user, item, 'all');
    lines.push(r);
    total += r.total;
  }
  if (!lines.length) throw new Error('Nothing sellable in your inventory.');
  return { lines, total, money: user.money };
}

function inventoryLines(user) {
  const entries = Object.entries(user.inventory || {}).filter(([, q]) => q > 0)
    .sort((a, b) => a[0].localeCompare(b[0]));
  return entries.map(([item, qty]) => ({
    item,
    name: nameOf(item),
    qty,
    price: PRICES[item] || 0,
    value: (PRICES[item] || 0) * qty,
  }));
}

/** Weighted pick from a LOOT-style table. rng injected for tests. */
function pickWeighted(table, rng = Math.random) {
  const totalW = table.reduce((s, [, w]) => s + w, 0);
  let roll = rng() * totalW;
  for (const entry of table) {
    roll -= entry[1];
    if (roll < 0) return { item: entry[0], weight: entry[1], rare: !!entry[2] };
  }
  const last = table[table.length - 1];
  return { item: last[0], weight: last[1], rare: !!last[2] };
}

/** Roll and grant one loot drop for hunt/fish/mine. */
function rollLoot(user, kind, opts = {}) {
  const table = LOOT[kind];
  if (!table) throw new Error(`Unknown gathering activity "${kind}".`);
  const loot = pickWeighted(table, opts.rng || Math.random);
  addItem(user, loot.item, 1);
  return loot;
}

module.exports = {
  PRICES, ITEM_NAMES, LOOT,
  nameOf, countItem, addItem, removeItem, sellPrice, sellItem, sellAll,
  inventoryLines, pickWeighted, rollLoot,
};
