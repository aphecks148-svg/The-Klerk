'use strict';

const { runActivity } = require('../core/gameplayEngine');
const inventoryService = require('./inventoryService');
const { getRecipe, listRecipes } = require('../data/recipeCatalog');

class CraftingError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CraftingError';
    this.code = code;
  }
}

/**
 * Craft one recipe. Materials and output commit in the same transaction as the
 * Activity idempotency record, so a retry or concurrent duplicate cannot
 * consume the inputs twice.
 */
async function craft(userId, recipeId, idempotencyKey) {
  const recipe = getRecipe(recipeId);
  if (!recipe) throw new CraftingError('INVALID_RECIPE', `Unknown recipe "${recipeId}". Use !recipes.`);

  return runActivity({
    userId,
    activity: `craft.${recipe.recipeId}`,
    idempotencyKey,
    roll: () => ({
      recipeId: recipe.recipeId,
      name: recipe.name,
      output: recipe.output,
      inputs: recipe.inputs,
    }),
    apply: async (session, doc) => {
      const result = doc.result;
      const consumed = [];
      for (const entry of result.inputs) {
        const removed = await inventoryService.removeItemWithinSession(
          userId,
          entry.itemId,
          entry.qty,
          session,
        );
        consumed.push({ itemId: entry.itemId, qty: removed.removed });
      }
      const added = await inventoryService.addItemWithinSession(
        userId,
        result.output.itemId,
        result.output.qty,
        session,
      );
      return {
        recipeId: result.recipeId,
        name: result.name,
        output: result.output,
        consumed,
        addedQty: result.output.qty,
        stackQty: added.qty,
      };
    },
  });
}

async function recipeStatus(userId) {
  const inventory = await inventoryService.getInventory(userId);
  const owned = new Map(inventory.items.map((entry) => [entry.itemId, entry.qty]));
  return listRecipes().map((recipe) => {
    const missing = recipe.inputs
      .filter((entry) => (owned.get(entry.itemId) || 0) < entry.qty)
      .map((entry) => ({
        itemId: entry.itemId,
        need: entry.qty,
        have: owned.get(entry.itemId) || 0,
      }));
    return { ...recipe, missing, ready: missing.length === 0 };
  });
}

module.exports = { CraftingError, craft, recipeStatus };