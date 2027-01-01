'use strict';

const { getItem } = require('./itemCatalog');

/**
 * Crafting recipes. Every recipe is priced at or above its output catalog value
 * so crafting cannot be used for arbitrage; it is a conversion/utility action.
 * Inputs and outputs use the same inventory item IDs as the rest of the bot.
 */
const RECIPES = Object.freeze({
  iron_sword: {
    recipeId: 'iron_sword',
    name: 'Forge Iron Sword',
    description: 'Smith a sturdy iron sword from ore and timber.',
    inputs: [
      { itemId: 'iron_ore', qty: 200 },
      { itemId: 'wood_log', qty: 50 },
    ],
    output: { itemId: 'iron_sword', qty: 1 },
  },
  steel_armor: {
    recipeId: 'steel_armor',
    name: 'Forge Steel Armor',
    description: 'Plate a steel armor with rare ore and iron.',
    inputs: [
      { itemId: 'iron_ore', qty: 300 },
      { itemId: 'rare_ore', qty: 2 },
    ],
    output: { itemId: 'steel_armor', qty: 1 },
  },
  refinement_core: {
    recipeId: 'refinement_core',
    name: 'Refine a Core',
    description: 'Refine rare ore and crystal shards into a refinement core.',
    inputs: [
      { itemId: 'rare_ore', qty: 4 },
      { itemId: 'crystal_shard', qty: 10 },
    ],
    output: { itemId: 'refinement_core', qty: 1 },
  },
  xp_boost: {
    recipeId: 'xp_boost',
    name: 'Brew an XP Boost',
    description: 'Distill a scroll and pet food into an XP boost.',
    inputs: [
      { itemId: 'crafting_scroll', qty: 2 },
      { itemId: 'pet_food', qty: 10 },
    ],
    output: { itemId: 'xp_boost', qty: 1 },
  },
  fuel_can: {
    recipeId: 'fuel_can',
    name: 'Distill Fuel',
    description: 'Distill ore and timber into fuel cans.',
    inputs: [
      { itemId: 'iron_ore', qty: 20 },
      { itemId: 'wood_log', qty: 10 },
    ],
    output: { itemId: 'fuel_can', qty: 10 },
  },
  media_credit: {
    recipeId: 'media_credit',
    name: 'Press Media Credits',
    description: 'Press scrolls and a refinement core into media credits.',
    inputs: [
      { itemId: 'crafting_scroll', qty: 10 },
      { itemId: 'refinement_core', qty: 1 },
    ],
    output: { itemId: 'media_credit', qty: 100 },
  },
  healing_potion: {
    recipeId: 'healing_potion',
    name: 'Distill Healing Potions',
    description: 'Distill rare ore and crystal shards into healing potions.',
    inputs: [
      { itemId: 'rare_ore', qty: 2 },
      { itemId: 'crystal_shard', qty: 5 },
    ],
    output: { itemId: 'healing_potion', qty: 5 },
  },
  poker_chip: {
    recipeId: 'poker_chip',
    name: 'Press Poker Chips',
    description: 'Press ore and timber into poker chips.',
    inputs: [
      { itemId: 'iron_ore', qty: 300 },
      { itemId: 'wood_log', qty: 100 },
    ],
    output: { itemId: 'poker_chip', qty: 500 },
  },
});

function inputValueMinor(recipe) {
  return recipe.inputs.reduce((total, entry) => {
    const item = getItem(entry.itemId);
    return total + (item ? item.valueMinor * entry.qty : 0);
  }, 0);
}

function outputValueMinor(recipe) {
  const item = getItem(recipe.output.itemId);
  return item ? item.valueMinor * recipe.output.qty : 0;
}

function listRecipes() {
  return Object.values(RECIPES).map((recipe) => ({
    ...recipe,
    inputValueMinor: inputValueMinor(recipe),
    outputValueMinor: outputValueMinor(recipe),
  }));
}

function getRecipe(recipeId) {
  if (typeof recipeId !== 'string') return null;
  return RECIPES[recipeId.trim().toLowerCase()] || null;
}

function assertRecipeCatalog() {
  for (const recipe of Object.values(RECIPES)) {
    if (!recipe.inputs.length || !recipe.output) throw new Error(`Recipe ${recipe.recipeId} needs inputs and an output.`);
    for (const entry of [...recipe.inputs, recipe.output]) {
      if (!Number.isSafeInteger(entry.qty) || entry.qty <= 0) {
        throw new Error(`Recipe ${recipe.recipeId} has an invalid quantity.`);
      }
      if (!getItem(entry.itemId)) throw new Error(`Recipe ${recipe.recipeId} uses unknown item ${entry.itemId}.`);
    }
    if (inputValueMinor(recipe) < outputValueMinor(recipe)) {
      throw new Error(`Recipe ${recipe.recipeId} would be profit-positive and is not allowed.`);
    }
  }
}

assertRecipeCatalog();

module.exports = {
  RECIPES,
  RECIPE_COUNT: Object.keys(RECIPES).length,
  getRecipe,
  listRecipes,
  inputValueMinor,
  outputValueMinor,
  assertRecipeCatalog,
};