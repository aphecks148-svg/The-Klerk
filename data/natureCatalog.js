'use strict';

/**
 * Nature & Resources gathering tables. Resources are inventory items from the
 * single item catalog; rare_ore is deliberately low-weight. Each resource has
 * a per-player cooldown so repeated spam cannot farm the same node instantly.
 * Yields are integer counts; one roll per gather.
 */
const RESOURCES = Object.freeze({
  wood_log: Object.freeze({
    id: 'wood_log',
    name: 'Wood Log',
    itemId: 'wood_log',
    cooldownMs: 3_600_000,
    yields: [
      { weight: 60, qty: 1 },
      { weight: 30, qty: 2 },
      { weight: 10, qty: 3 },
    ],
  }),
  iron_ore: Object.freeze({
    id: 'iron_ore',
    name: 'Iron Ore',
    itemId: 'iron_ore',
    cooldownMs: 3_600_000,
    yields: [
      { weight: 70, qty: 1 },
      { weight: 25, qty: 2 },
      { weight: 5, qty: 3 },
    ],
  }),
  crystal_shard: Object.freeze({
    id: 'crystal_shard',
    name: 'Crystal Shard',
    itemId: 'crystal_shard',
    cooldownMs: 3_600_000,
    yields: [
      { weight: 90, qty: 1 },
      { weight: 9, qty: 2 },
      { weight: 1, qty: 3 },
    ],
  }),
  rare_ore: Object.freeze({
    id: 'rare_ore',
    name: 'Rare Ore',
    itemId: 'rare_ore',
    cooldownMs: 6 * 3_600_000,
    yields: [
      { weight: 97, qty: 1 },
      { weight: 3, qty: 2 },
    ],
  }),
});

function getNatureResource(resourceId) {
  if (typeof resourceId !== 'string') return null;
  return RESOURCES[resourceId.trim().toLowerCase()] || null;
}

function listNatureResources() {
  return Object.values(RESOURCES).map((entry) => ({
    id: entry.id,
    name: entry.name,
    itemId: entry.itemId,
    cooldownMs: entry.cooldownMs,
    yields: entry.yields.map((yieldEntry) => ({ weight: yieldEntry.weight, qty: yieldEntry.qty })),
  }));
}

module.exports = { RESOURCES, NATURE_RESOURCE_IDS: Object.keys(RESOURCES), getNatureResource, listNatureResources };