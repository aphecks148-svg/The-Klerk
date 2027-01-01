'use strict';

const { getItem } = require('../data/itemCatalog');
const playerService = require('../services/playerService');
const {
  InventoryError,
  consumeItem,
  getInventory,
  getInventoryValue,
  removeItem,
  repair: repairItem,
  refuel: refuelItem,
  useOnce,
} = require('../services/inventoryService');
const { requireArg, parseCount, inventoryLines } = require('./_helpers');

async function inventory(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const data = await getInventory(ctx.senderId);
  const lines = inventoryLines(data, 50);
  if (data.items.length === 0) lines.unshift('Inventory is empty. Buy bundles in !market or earn items from activities.');
  await ctx.reply(lines.join('\n'));
  return { itemTypes: data.items.length, totalValueMinor: data.totalValueMinor };
}

async function value(ctx) {
  const total = await getInventoryValue(ctx.senderId);
  await ctx.reply(`Inventory value: ${total} K-Cash (cash value at catalog prices, not trade value).`);
  return { totalValueMinor: total };
}

async function use(ctx) {
  const itemId = requireArg(ctx, 0, 'itemId').toLowerCase();
  const item = getItem(itemId);
  if (!item) throw new Error(`Unknown item "${itemId}". Use !inventory to see your item IDs.`);

  if (item.storage === 'vehicle') {
    throw new Error(`${item.name} is a vehicle. Use !refuel ${itemId} for fuel and GTA commands to drive it.`);
  }
  if (item.durable) {
    const result = await useOnce(ctx.senderId, itemId);
    const lines = [`Used 1 ${item.name}. Durability: ${result.remaining}/${item.maxDurability}.`];
    if (result.broken) lines.push('It is now broken — repair it with !repair.');
    await ctx.reply(lines.join('\n'));
    return { itemId, remaining: result.remaining, broken: result.broken };
  }

  const result = await consumeItem(ctx.senderId, itemId, 1);
  await ctx.reply(`Consumed 1 ${item.name}.`);
  return { itemId, remaining: result.remaining };
}

async function drop(ctx) {
  const itemId = requireArg(ctx, 0, 'itemId').toLowerCase();
  const item = getItem(itemId);
  if (!item) throw new Error(`Unknown item "${itemId}".`);
  const qty = parseCount(ctx, 1, 1, 999);
  const result = await removeItem(ctx.senderId, itemId, qty);
  const lines = [`Dropped ${result.removed} ${item.name}.`];
  if (result.deleted) lines.push('The stack was removed from your inventory.');
  else lines.push(`Remaining: ${result.remaining}.`);
  await ctx.reply(lines.join('\n'));
  return { itemId, removed: result.removed, remaining: result.remaining, deleted: result.deleted };
}

async function repair(ctx) {
  const itemId = requireArg(ctx, 0, 'itemId').toLowerCase();
  const item = getItem(itemId);
  if (!item) throw new Error(`Unknown item "${itemId}".`);
  if (!item.durable) throw new Error(`${item.name} is not durable and cannot be repaired.`);
  const result = await repairItem(ctx.senderId, itemId);
  if (!result.ok) {
    await ctx.reply(`${item.name} is already at full condition (${result.durability}/${item.maxDurability}).`);
    return { itemId, ok: false, reason: result.reason };
  }
  await ctx.reply(`Repaired ${item.name} to ${result.durability}/${item.maxDurability}.`);
  return { itemId, durability: result.durability };
}

async function refuel(ctx) {
  const itemId = requireArg(ctx, 0, 'itemId').toLowerCase();
  const item = getItem(itemId);
  if (!item) throw new Error(`Unknown item "${itemId}".`);
  if (item.storage !== 'vehicle') throw new InventoryError('NOT_VEHICLE', `${item.name} is not a vehicle.`);
  const result = await refuelItem(ctx.senderId, itemId);
  if (!result.ok) {
    await ctx.reply(`${item.name} is already full (${result.fuel}/${item.maxFuel}).`);
    return { itemId, ok: false, reason: result.reason };
  }
  await ctx.reply(`Refueled ${item.name} to ${result.fuel}/${item.maxFuel}.`);
  return { itemId, fuel: result.fuel, maxFuel: result.maxFuel };
}

module.exports = [
  {
    name: 'inventory',
    aliases: ['inv', 'i'],
    category: 'inventory',
    description: 'Show your items, quantities, condition, fuel, and market value.',
    usage: '!inventory',
    permission: 'player',
    cooldownMs: 1000,
    handler: inventory,
  },
  {
    name: 'value',
    aliases: ['worth'],
    category: 'inventory',
    description: 'Show the total catalog value of your inventory.',
    usage: '!value',
    permission: 'player',
    cooldownMs: 1000,
    handler: value,
  },
  {
    name: 'use',
    aliases: ['useitem'],
    category: 'inventory',
    description: 'Consume a consumable or spend one durability point on a tool.',
    usage: '!use <itemId>',
    permission: 'player',
    cooldownMs: 1000,
    handler: use,
  },
  {
    name: 'drop',
    aliases: ['discard'],
    category: 'inventory',
    description: 'Remove items from your inventory.',
    usage: '!drop <itemId> [qty]',
    permission: 'player',
    cooldownMs: 1000,
    handler: drop,
  },
  {
    name: 'repair',
    aliases: ['fix'],
    category: 'inventory',
    description: 'Repair a durable tool or weapon to full durability.',
    usage: '!repair <itemId>',
    permission: 'player',
    cooldownMs: 1000,
    handler: repair,
  },
  {
    name: 'refuel',
    aliases: ['fuel'],
    category: 'inventory',
    description: 'Refill a vehicle tank to its maximum capacity.',
    usage: '!refuel <itemId>',
    permission: 'player',
    cooldownMs: 1000,
    handler: refuel,
  },
];