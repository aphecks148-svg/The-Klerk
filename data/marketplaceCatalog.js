'use strict';

/**
 * Central Marketplace product registry. A product is a bundle that grants a
 * catalog item and is priced in integer minor units. Business Empire and
 * Properties & Real Estate are separate service-owned assets and are not
 * products here; the validation below enforces that boundary at startup.
 */

const { getItem } = require('./itemCatalog');

function defineProduct(definition) {
  return Object.freeze({
    ...definition,
  });
}

const PRODUCTS = Object.freeze({
  iron_ore_x10: defineProduct({
    productId: 'iron_ore_x10',
    name: 'Iron Ore Bundle (10)',
    itemId: 'iron_ore',
    grantQty: 10,
    priceMinor: 30_000,
    maxPurchaseQty: 50,
    description: 'Ten units of common ore for crafting and mining.',
  }),

  wood_log_x10: defineProduct({
    productId: 'wood_log_x10',
    name: 'Wood Log Bundle (10)',
    itemId: 'wood_log',
    grantQty: 10,
    priceMinor: 15_000,
    maxPurchaseQty: 50,
    description: 'Ten units of basic timber.',
  }),

  crystal_shard_x5: defineProduct({
    productId: 'crystal_shard_x5',
    name: 'Crystal Shard Bundle (5)',
    itemId: 'crystal_shard',
    grantQty: 5,
    priceMinor: 150_000,
    maxPurchaseQty: 20,
    description: 'Five resonant shards for high-tier crafting.',
  }),

  healing_potion_x5: defineProduct({
    productId: 'healing_potion_x5',
    name: 'Healing Potion Bundle (5)',
    itemId: 'healing_potion',
    grantQty: 5,
    priceMinor: 150_000,
    maxPurchaseQty: 100,
    description: 'Five health-restoring potions.',
  }),

  mana_potion_x3: defineProduct({
    productId: 'mana_potion_x3',
    name: 'Mana Potion Bundle (3)',
    itemId: 'mana_potion',
    grantQty: 3,
    priceMinor: 150_000,
    maxPurchaseQty: 100,
    description: 'Three mana-restoring potions.',
  }),

  xp_boost_x2: defineProduct({
    productId: 'xp_boost_x2',
    name: 'XP Boost Bundle (2)',
    itemId: 'xp_boost',
    grantQty: 2,
    priceMinor: 250_000,
    maxPurchaseQty: 50,
    description: 'Two temporary experience boosts.',
  }),

  pet_food_x10: defineProduct({
    productId: 'pet_food_x10',
    name: 'Pet Food Bundle (10)',
    itemId: 'pet_food',
    grantQty: 10,
    priceMinor: 60_000,
    maxPurchaseQty: 90,
    description: 'Ten portions of companion food.',
  }),

  poker_chip_x500: defineProduct({
    productId: 'poker_chip_x500',
    name: 'Poker Chip Bundle (500)',
    itemId: 'poker_chip',
    grantQty: 500,
    priceMinor: 750_000,
    maxPurchaseQty: 19,
    description: 'Five hundred casino chips.',
  }),

  crafting_scroll_x2: defineProduct({
    productId: 'crafting_scroll_x2',
    name: 'Crafting Scroll Bundle (2)',
    itemId: 'crafting_scroll',
    grantQty: 2,
    priceMinor: 200_000,
    maxPurchaseQty: 100,
    description: 'Two one-use crafting scrolls.',
  }),

  refinement_core_x1: defineProduct({
    productId: 'refinement_core_x1',
    name: 'Refinement Core',
    itemId: 'refinement_core',
    grantQty: 1,
    priceMinor: 1_500_000,
    maxPurchaseQty: 50,
    description: 'A rare core material for refining and upgrades.',
  }),

  iron_sword_x1: defineProduct({
    productId: 'iron_sword_x1',
    name: 'Iron Sword',
    itemId: 'iron_sword',
    grantQty: 1,
    priceMinor: 600_000,
    maxPurchaseQty: 1,
    description: 'A sturdy blade, stored until equipped.',
  }),

  steel_armor_x1: defineProduct({
    productId: 'steel_armor_x1',
    name: 'Steel Armor',
    itemId: 'steel_armor',
    grantQty: 1,
    priceMinor: 1_200_000,
    maxPurchaseQty: 1,
    description: 'Protection that wears with use and can be repaired.',
  }),

  title_charm_x1: defineProduct({
    productId: 'title_charm_x1',
    name: 'Title Charm',
    itemId: 'title_charm',
    grantQty: 1,
    priceMinor: 2_500_000,
    maxPurchaseQty: 1,
    description: 'A single-durability equipment charm.',
  }),

  badged_car_x1: defineProduct({
    productId: 'badged_car_x1',
    name: 'Badged Car',
    itemId: 'badged_car',
    grantQty: 1,
    priceMinor: 60_000_000,
    maxPurchaseQty: 1,
    description: 'A 500k K-Cash vehicle with a 100-unit fuel tank.',
  }),

  hyperbike_x1: defineProduct({
    productId: 'hyperbike_x1',
    name: 'Hyperbike',
    itemId: 'hyperbike',
    grantQty: 1,
    priceMinor: 6_000_000,
    maxPurchaseQty: 1,
    description: 'A fast epic vehicle with a 100-unit fuel tank.',
  }),

  fuel_can_x10: defineProduct({
    productId: 'fuel_can_x10',
    name: 'Fuel Can Bundle (10)',
    itemId: 'fuel_can',
    grantQty: 10,
    priceMinor: 60_000,
    maxPurchaseQty: 90,
    description: 'Ten portable fuel cans.',
  }),

  broadcast_pass_x5: defineProduct({
    productId: 'broadcast_pass_x5',
    name: 'Broadcast Pass Bundle (5)',
    itemId: 'broadcast_pass',
    grantQty: 5,
    priceMinor: 250_000,
    maxPurchaseQty: 20,
    description: 'Five single-use group broadcast passes.',
  }),

  media_credit_x100: defineProduct({
    productId: 'media_credit_x100',
    name: 'Media Credit Bundle (100)',
    itemId: 'media_credit',
    grantQty: 100,
    priceMinor: 1_200_000,
    maxPurchaseQty: 5,
    description: 'One hundred media/AI utility credits.',
  }),

  rocket_charge_x10: defineProduct({
    productId: 'rocket_charge_x10',
    name: 'Rocket Charge Bundle (10)',
    itemId: 'rocket_charge',
    grantQty: 10,
    priceMinor: 25_000_000,
    maxPurchaseQty: 20,
    description: 'Ten heavy ordnance charges.',
  }),
});

function assertMarketplaceCatalog() {
  const seen = new Set();

  for (const [key, product] of Object.entries(PRODUCTS)) {
    if (product.productId !== key) throw new Error(`Product key ${key} does not match productId ${product.productId}`);
    if (seen.has(product.productId)) throw new Error(`Duplicate product ${product.productId}`);
    seen.add(product.productId);

    const item = getItem(product.itemId);
    if (!item) throw new Error(`Product ${key} references unknown item ${product.itemId}`);
    if (!item.purchasable) throw new Error(`Product ${key} references non-purchasable item ${item.itemId}`);
    if (item.category === 'Business Empire' || item.category === 'Properties & Real Estate') {
      throw new Error(`Product ${key} must not be a Business/Property item`);
    }
    if (item.itemId.startsWith('business_') || item.itemId.startsWith('property_')) {
      throw new Error(`Product ${key} must not reference a Business/Property item`);
    }
    if (!Number.isSafeInteger(product.priceMinor) || product.priceMinor <= 0) {
      throw new Error(`Invalid price for ${key}`);
    }
    if (!Number.isSafeInteger(product.grantQty) || product.grantQty < 1) {
      throw new Error(`Invalid grantQty for ${key}`);
    }
    if (!Number.isSafeInteger(product.maxPurchaseQty) || product.maxPurchaseQty < 1) {
      throw new Error(`Invalid maxPurchaseQty for ${key}`);
    }
    if (!product.name || !product.description) throw new Error(`Missing name/description for ${key}`);
  }
}

assertMarketplaceCatalog();

function getProduct(productId) {
  return typeof productId === 'string' && Object.prototype.hasOwnProperty.call(PRODUCTS, productId)
    ? PRODUCTS[productId]
    : null;
}

function isKnownProduct(productId) {
  return getProduct(productId) !== null;
}

module.exports = {
  PRODUCTS,
  PRODUCT_COUNT: Object.keys(PRODUCTS).length,
  getProduct,
  isKnownProduct,
  assertMarketplaceCatalog,
};