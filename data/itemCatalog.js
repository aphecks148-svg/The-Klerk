'use strict';

/**
 * The single item catalog. Inventory rows store only itemId and runtime state;
 * names, values, categories, stack limits, and trade rules come from here so a
 * player can never be given an item that the catalog does not know about.
 *
 * Values are integer minor units (100 minor = 1 K-Cash). Business Empire and
 * Properties & Real Estate are service-owned assets, not inventory items, and
 * are deliberately excluded from this catalog and from the marketplace.
 */

const CATEGORIES = Object.freeze([
  'Economy & Banking',
  'RPG & Progression',
  'Pets & Companions',
  'Nature & Resources',
  'GTA & Vehicles',
  'Combat & Equipment',
  'Quests & Missions',
  'Central Marketplace',
  'Inventory & Crafting',
  'Business Empire',
  'Properties & Real Estate',
  'Casino & Games',
  'Social & Community',
  'AI, Media & Utilities',
  'Group, Admin & System',
]);

const RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
const STORAGE = Object.freeze(['inventory', 'equipment', 'vehicle']);
const ACQUISITIONS = Object.freeze(['purchase', 'mine', 'quest', 'casino', 'boss', 'admin']);

const NON_PURCHASABLE_ACQUISITIONS = new Set(['mine', 'quest', 'casino', 'boss', 'admin']);

function define(definition) {
  const item = {
    tradable: true,
    purchasable: true,
    acquisition: 'purchase',
    dropRate: 0,
    ...definition,
  };

  if (item.storage === 'equipment' || item.storage === 'vehicle') {
    item.maxStack = 1;
    item.durable = true;
  }

  if (item.storage === 'vehicle') {
    item.maxFuel = item.maxFuel || 100;
    item.fuel = item.fuel == null ? item.maxFuel : item.fuel;
  } else {
    item.maxFuel = 0;
    item.fuel = null;
  }

  if (item.durable) {
    item.maxDurability = item.maxDurability || 100;
    item.durability = item.durability == null ? item.maxDurability : item.durability;
  } else {
    item.maxDurability = 0;
    item.durability = 0;
  }

  if (item.storage === 'inventory') item.maxStack = item.maxStack || 999;

  return Object.freeze(item);
}

const ITEMS = Object.freeze({
  iron_ore: define({
    itemId: 'iron_ore',
    name: 'Iron Ore',
    category: 'Nature & Resources',
    kind: 'material',
    rarity: 'common',
    valueMinor: 2_500,
    maxStack: 999,
    storage: 'inventory',
    description: 'Common ore used for crafting and mining activities.',
  }),

  wood_log: define({
    itemId: 'wood_log',
    name: 'Wood Log',
    category: 'Nature & Resources',
    kind: 'material',
    rarity: 'common',
    valueMinor: 1_000,
    maxStack: 999,
    storage: 'inventory',
    description: 'Basic timber for building and crafting.',
  }),

  crystal_shard: define({
    itemId: 'crystal_shard',
    name: 'Crystal Shard',
    category: 'Nature & Resources',
    kind: 'material',
    rarity: 'uncommon',
    valueMinor: 25_000,
    maxStack: 250,
    storage: 'inventory',
    description: 'A resonant shard used in high-tier crafting.',
  }),

  rare_ore: define({
    itemId: 'rare_ore',
    name: 'Rare Ore',
    category: 'Nature & Resources',
    kind: 'material',
    rarity: 'rare',
    valueMinor: 250_000,
    maxStack: 100,
    storage: 'inventory',
    acquisition: 'mine',
    dropRate: 0.02,
    purchasable: false,
    description: 'Rare ore from difficult deposits; not sold in the marketplace.',
  }),

  ancient_relic: define({
    itemId: 'ancient_relic',
    name: 'Ancient Relic',
    category: 'Quests & Missions',
    kind: 'relic',
    rarity: 'legendary',
    valueMinor: 500_000_000,
    maxStack: 1,
    storage: 'inventory',
    acquisition: 'quest',
    dropRate: 0,
    purchasable: false,
    description: 'A quest reward worth millions; cannot be bought.',
  }),

  iron_sword: define({
    itemId: 'iron_sword',
    name: 'Iron Sword',
    category: 'Combat & Equipment',
    kind: 'weapon',
    rarity: 'uncommon',
    valueMinor: 500_000,
    maxStack: 1,
    storage: 'equipment',
    durable: true,
    maxDurability: 100,
    durability: 100,
    description: 'A sturdy blade stored in equipment slots until equipped.',
  }),

  steel_armor: define({
    itemId: 'steel_armor',
    name: 'Steel Armor',
    category: 'Combat & Equipment',
    kind: 'armor',
    rarity: 'rare',
    valueMinor: 1_000_000,
    maxStack: 1,
    storage: 'equipment',
    durable: true,
    maxDurability: 100,
    durability: 100,
    description: 'Protection that wears with use and can be repaired.',
  }),

  healing_potion: define({
    itemId: 'healing_potion',
    name: 'Healing Potion',
    category: 'Combat & Equipment',
    kind: 'consumable',
    rarity: 'common',
    valueMinor: 25_000,
    maxStack: 999,
    storage: 'inventory',
    description: 'Restores health when consumed.',
  }),

  mana_potion: define({
    itemId: 'mana_potion',
    name: 'Mana Potion',
    category: 'Combat & Equipment',
    kind: 'consumable',
    rarity: 'uncommon',
    valueMinor: 40_000,
    maxStack: 999,
    storage: 'inventory',
    description: 'Restores mana when consumed.',
  }),

  rocket_charge: define({
    itemId: 'rocket_charge',
    name: 'Rocket Charge',
    category: 'Combat & Equipment',
    kind: 'ammo',
    rarity: 'rare',
    valueMinor: 2_000_000,
    maxStack: 200,
    storage: 'inventory',
    description: 'Heavy ordnance for high-impact actions.',
  }),

  badged_car: define({
    itemId: 'badged_car',
    name: 'Badged Car',
    category: 'GTA & Vehicles',
    kind: 'vehicle',
    rarity: 'rare',
    valueMinor: 50_000_000,
    maxStack: 1,
    storage: 'vehicle',
    durable: true,
    maxDurability: 200,
    durability: 200,
    maxFuel: 100,
    fuel: 100,
    description: 'An expensive vehicle with a 100-unit fuel tank.',
  }),

  hyperbike: define({
    itemId: 'hyperbike',
    name: 'Hyperbike',
    category: 'GTA & Vehicles',
    kind: 'vehicle',
    rarity: 'epic',
    valueMinor: 5_000_000,
    maxStack: 1,
    storage: 'vehicle',
    durable: true,
    maxDurability: 100,
    durability: 100,
    maxFuel: 100,
    fuel: 100,
    description: 'A fast epic vehicle with a 100-unit fuel tank.',
  }),

  fuel_can: define({
    itemId: 'fuel_can',
    name: 'Fuel Can',
    category: 'GTA & Vehicles',
    kind: 'consumable',
    rarity: 'common',
    valueMinor: 5_000,
    maxStack: 999,
    storage: 'inventory',
    description: 'Portable fuel for off-vehicle use.',
  }),

  xp_boost: define({
    itemId: 'xp_boost',
    name: 'XP Boost',
    category: 'RPG & Progression',
    kind: 'consumable',
    rarity: 'uncommon',
    valueMinor: 100_000,
    maxStack: 200,
    storage: 'inventory',
    description: 'Grants a temporary experience bonus when used.',
  }),

  pet_food: define({
    itemId: 'pet_food',
    name: 'Pet Food',
    category: 'Pets & Companions',
    kind: 'consumable',
    rarity: 'common',
    valueMinor: 5_000,
    maxStack: 999,
    storage: 'inventory',
    description: 'Feeds a companion.',
  }),

  title_charm: define({
    itemId: 'title_charm',
    name: 'Title Charm',
    category: 'RPG & Progression',
    kind: 'charm',
    rarity: 'rare',
    valueMinor: 2_000_000,
    maxStack: 1,
    storage: 'equipment',
    durable: true,
    maxDurability: 1,
    durability: 1,
    description: 'A single-durability charm worn in an equipment slot.',
  }),

  poker_chip: define({
    itemId: 'poker_chip',
    name: 'Poker Chip',
    category: 'Casino & Games',
    kind: 'consumable',
    rarity: 'common',
    valueMinor: 1_000,
    maxStack: 9_999,
    storage: 'inventory',
    description: 'Casino chip used in table games.',
  }),

  lucky_seven_token: define({
    itemId: 'lucky_seven_token',
    name: 'Lucky Seven Token',
    category: 'Casino & Games',
    kind: 'token',
    rarity: 'rare',
    valueMinor: 250_000,
    maxStack: 100,
    storage: 'inventory',
    acquisition: 'casino',
    dropRate: 0.01,
    purchasable: false,
    description: 'A rare casino token won from high-stakes play.',
  }),

  crafting_scroll: define({
    itemId: 'crafting_scroll',
    name: 'Crafting Scroll',
    category: 'Inventory & Crafting',
    kind: 'consumable',
    rarity: 'uncommon',
    valueMinor: 75_000,
    maxStack: 200,
    storage: 'inventory',
    description: 'Unlocks a one-use crafting recipe.',
  }),

  refinement_core: define({
    itemId: 'refinement_core',
    name: 'Refinement Core',
    category: 'Inventory & Crafting',
    kind: 'material',
    rarity: 'rare',
    valueMinor: 1_000_000,
    maxStack: 50,
    storage: 'inventory',
    description: 'Core material used for refining and upgrades.',
  }),

  broadcast_pass: define({
    itemId: 'broadcast_pass',
    name: 'Broadcast Pass',
    category: 'Social & Community',
    kind: 'consumable',
    rarity: 'uncommon',
    valueMinor: 50_000,
    maxStack: 100,
    storage: 'inventory',
    description: 'Allows one group broadcast when used.',
  }),

  media_credit: define({
    itemId: 'media_credit',
    name: 'Media Credit',
    category: 'AI, Media & Utilities',
    kind: 'consumable',
    rarity: 'common',
    valueMinor: 10_000,
    maxStack: 500,
    storage: 'inventory',
    description: 'Credits media and AI utility actions.',
  }),

  group_boost: define({
    itemId: 'group_boost',
    name: 'Group Boost',
    category: 'Group, Admin & System',
    kind: 'consumable',
    rarity: 'rare',
    valueMinor: 1_000_000,
    maxStack: 50,
    storage: 'inventory',
    acquisition: 'admin',
    tradable: false,
    purchasable: false,
    description: 'An administrator-only group boost; never player-tradable.',
  }),

  system_key: define({
    itemId: 'system_key',
    name: 'System Key',
    category: 'Group, Admin & System',
    kind: 'key',
    rarity: 'legendary',
    valueMinor: 100_000_000,
    maxStack: 1,
    storage: 'inventory',
    acquisition: 'admin',
    tradable: false,
    purchasable: false,
    description: 'An administrative system key; never player-tradable or purchasable.',
  }),
});

function assertCatalog() {
  const seen = new Set();

  for (const [key, item] of Object.entries(ITEMS)) {
    if (item.itemId !== key) throw new Error(`Catalog key ${key} does not match itemId ${item.itemId}`);
    if (seen.has(item.itemId)) throw new Error(`Duplicate catalog itemId ${item.itemId}`);
    seen.add(item.itemId);

    if (!CATEGORIES.includes(item.category)) throw new Error(`Invalid category for ${item.itemId}: ${item.category}`);
    if (!RARITIES.includes(item.rarity)) throw new Error(`Invalid rarity for ${item.itemId}: ${item.rarity}`);
    if (!STORAGE.includes(item.storage)) throw new Error(`Invalid storage for ${item.itemId}: ${item.storage}`);
    if (!ACQUISITIONS.includes(item.acquisition)) throw new Error(`Invalid acquisition for ${item.itemId}: ${item.acquisition}`);
    if (!Number.isSafeInteger(item.valueMinor) || item.valueMinor <= 0) {
      throw new Error(`Invalid value for ${item.itemId}`);
    }
    if (!Number.isSafeInteger(item.maxStack) || item.maxStack < 1) {
      throw new Error(`Invalid maxStack for ${item.itemId}`);
    }
    if (item.storage === 'equipment' || item.storage === 'vehicle') {
      if (item.maxStack !== 1) throw new Error(`${item.itemId} must have maxStack 1`);
      if (!item.durable) throw new Error(`${item.itemId} must be durable`);
    }
    if (item.storage === 'vehicle') {
      if (!Number.isSafeInteger(item.maxFuel) || item.maxFuel < 1) throw new Error(`Invalid maxFuel for ${item.itemId}`);
      if (item.fuel == null || item.fuel < 0 || item.fuel > item.maxFuel) {
        throw new Error(`Invalid fuel for ${item.itemId}`);
      }
    } else if (item.maxFuel !== 0 || item.fuel != null) {
      throw new Error(`${item.itemId} must not carry vehicle fuel`);
    }
    if (item.durable) {
      if (!Number.isSafeInteger(item.maxDurability) || item.maxDurability < 1) {
        throw new Error(`Invalid maxDurability for ${item.itemId}`);
      }
      if (item.durability == null || item.durability < 0 || item.durability > item.maxDurability) {
        throw new Error(`Invalid durability for ${item.itemId}`);
      }
    } else if (item.maxDurability !== 0 || item.durability !== 0) {
      throw new Error(`${item.itemId} must not have durability`);
    }
    if (item.acquisition === 'purchase' && !item.purchasable) {
      throw new Error(`${item.itemId} is purchasable but not marked purchasable`);
    }
    if (item.acquisition !== 'purchase' && item.purchasable) {
      throw new Error(`${item.itemId} is not purchase-acquirement but is purchasable`);
    }
    if (item.acquisition === 'admin' && item.tradable) {
      throw new Error(`${item.itemId} is an admin item and must not be tradable`);
    }
    if (item.category === 'Business Empire' || item.category === 'Properties & Real Estate') {
      throw new Error(`${item.itemId} must not live in a Business/Property category`);
    }
    if (item.itemId.startsWith('business_') || item.itemId.startsWith('property_')) {
      throw new Error(`${item.itemId} must not be an inventory item`);
    }
  }
}

assertCatalog();

function getItem(itemId) {
  return typeof itemId === 'string' && Object.prototype.hasOwnProperty.call(ITEMS, itemId) ? ITEMS[itemId] : null;
}

function isKnownItem(itemId) {
  return getItem(itemId) !== null;
}

module.exports = {
  CATEGORIES,
  RARITIES,
  STORAGE,
  ACQUISITIONS,
  ITEMS,
  ITEM_COUNT: Object.keys(ITEMS).length,
  getItem,
  isKnownItem,
  assertCatalog,
};