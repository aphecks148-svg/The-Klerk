'use strict';

const { ITEMS, getItem } = require('../data/itemCatalog');
const { formatMinor } = require('../core/money');
const playerService = require('../services/playerService');
const craftingService = require('../services/craftingService');
const sellService = require('../services/sellService');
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
const {
  requireArg,
  optionalArg,
  parseCount,
  idempotencyKey,
  formatMoney,
  inventoryLines,
} = require('./_helpers');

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

async function craft(ctx) {
  const recipeId = requireArg(ctx, 0, 'recipeId').toLowerCase();
  const result = await craftingService.craft(ctx.senderId, recipeId, idempotencyKey(ctx, 'craft'));
  const consumed = result.consumed.map((entry) => `${entry.qty} ${entry.itemId}`).join(', ');
  const lines = [
    `Crafted ${result.output.qty} ${result.output.itemId} (${result.name}).`,
    `Consumed: ${consumed}.`,
    `Stack now: ${result.stackQty} ${result.output.itemId}.`,
  ];
  if (result.idempotent) lines.unshift('Repeat craft detected; original receipt returned (no double consumption).');
  await ctx.reply(lines.join('\n'));
  return result;
}

async function recipes(ctx) {
  const query = optionalArg(ctx, 0, '').trim().toLowerCase();
  const statuses = await craftingService.recipeStatus(ctx.senderId);
  const filtered = query
    ? statuses.filter((recipe) =>
      recipe.recipeId.toLowerCase().includes(query) || recipe.name.toLowerCase().includes(query))
    : statuses;
  if (filtered.length === 0) {
    await ctx.reply('No recipes match that query. Use !recipes for the full list.');
    return { count: 0 };
  }
  const lines = [query ? `Recipes matching "${query}":` : 'Recipes & blueprints:'];
  for (const recipe of filtered) {
    const inputs = recipe.inputs.map((entry) => `${entry.qty} ${entry.itemId}`).join(', ');
    lines.push(`!craft ${recipe.recipeId} — ${recipe.name}`);
    lines.push(`  Inputs: ${inputs}; output: ${recipe.output.qty} ${recipe.output.itemId}.`);
    lines.push(
      `  Value: inputs ${formatMinor(recipe.inputValueMinor)} vs output ${formatMinor(recipe.outputValueMinor)}`
      + ` — ${recipe.ready ? 'ready to craft' : 'missing materials'}.`,
    );
  }
  await ctx.reply(lines.join('\n'));
  return { count: filtered.length };
}

async function sellitem(ctx) {
  const itemId = requireArg(ctx, 0, 'itemId').toLowerCase();
  const qty = parseCount(ctx, 1, 1, 999);
  const result = await sellService.sellItem(ctx.senderId, itemId, qty, idempotencyKey(ctx, 'sellitem'));
  const lines = [
    `Sold ${result.qty} ${itemId} for ${formatMoney(result.netMinor)} after a ${formatMoney(result.feeMinor)} fee.`,
    `Gross ${formatMoney(result.grossMinor)}; wallet now ${formatMoney(result.balanceAfter)}.`,
  ];
  if (result.idempotent) lines.unshift('Repeat sale detected; original receipt returned.');
  await ctx.reply(lines.join('\n'));
  return result;
}

async function iteminfo(ctx) {
  const itemId = requireArg(ctx, 0, 'itemId').toLowerCase();
  const item = getItem(itemId);
  if (!item) throw new Error(`Unknown item "${itemId}". Use !itemsearch or !inventory to see valid IDs.`);
  const lines = [
    `${item.name} (${itemId})`,
    `Category: ${item.category} | Rarity: ${item.rarity} | Value: ${formatMinor(item.valueMinor)} K-Cash`,
    `Stack: ${item.maxStack}`
      + (item.durable ? ` | Durability: ${item.durability}/${item.maxDurability}` : '')
      + (item.storage === 'vehicle' ? ` | Fuel: ${item.fuel}/${item.maxFuel}` : ''),
  ];
  if (item.description) lines.push(item.description);
  lines.push(`Acquisition: ${item.acquisition}${item.tradable ? ' | tradable' : ' | non-tradable'}`);
  await ctx.reply(lines.join('\n'));
  return { itemId, name: item.name, valueMinor: item.valueMinor };
}

async function compare(ctx) {
  const a = requireArg(ctx, 0, 'first itemId').toLowerCase();
  const b = requireArg(ctx, 1, 'second itemId').toLowerCase();
  const left = getItem(a);
  const right = getItem(b);
  if (!left) throw new Error(`Unknown item "${a}".`);
  if (!right) throw new Error(`Unknown item "${b}".`);
  const lines = [
    `${left.name} vs ${right.name}`,
    `- ${left.itemId}: ${formatMinor(left.valueMinor)} K-Cash, stack ${left.maxStack}, ${left.category}`,
    `- ${right.itemId}: ${formatMinor(right.valueMinor)} K-Cash, stack ${right.maxStack}, ${right.category}`,
  ];
  if (left.durable || right.durable) {
    lines.push(
      `- Durability: ${left.durable ? `${left.durability}/${left.maxDurability}` : 'n/a'}`
      + ` vs ${right.durable ? `${right.durability}/${right.maxDurability}` : 'n/a'}`,
    );
  }
  lines.push(`- Value difference: ${formatMinor(right.valueMinor - left.valueMinor)} K-Cash (right minus left).`);
  await ctx.reply(lines.join('\n'));
  return { a: left.itemId, b: right.itemId, valueDifferenceMinor: right.valueMinor - left.valueMinor };
}

async function itemsearch(ctx) {
  const query = ctx.args.join(' ').trim().toLowerCase();
  if (!query) throw new Error(`Usage: ${ctx.command.usage}`);
  const matches = Object.values(ITEMS)
    .filter((item) => `${item.itemId} ${item.name} ${item.category}`.toLowerCase().includes(query))
    .slice(0, 30);
  if (matches.length === 0) {
    await ctx.reply(`No items match "${query}".`);
    return { count: 0 };
  }
  const lines = [`Items matching "${query}":`];
  for (const item of matches) {
    lines.push(`!${item.itemId} — ${item.name} — ${formatMinor(item.valueMinor)} K-Cash — ${item.category} (stack ${item.maxStack})`);
  }
  if (matches.length === 30) lines.push('... showing the first 30 matches.');
  await ctx.reply(lines.join('\n'));
  return { count: matches.length };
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
  {
    name: 'craft',
    aliases: ['make'],
    category: 'inventory',
    description: 'Craft a recipe from inventory materials; recipes are priced at or above output value.',
    usage: '!craft <recipeId>',
    permission: 'player',
    cooldownMs: 3000,
    handler: craft,
  },
  {
    name: 'recipes',
    aliases: ['blueprints'],
    category: 'inventory',
    description: 'List recipes, their inputs/outputs, values, and whether materials are ready.',
    usage: '!recipes [query]',
    permission: 'player',
    cooldownMs: 1000,
    handler: recipes,
  },
  {
    name: 'sellitem',
    aliases: ['sell'],
    category: 'inventory',
    description: 'Sell inventory at catalog value minus a 50% fee.',
    usage: '!sell <itemId> [qty]',
    permission: 'player',
    cooldownMs: 3000,
    handler: sellitem,
  },
  {
    name: 'iteminfo',
    aliases: ['info'],
    category: 'inventory',
    description: 'Show an item catalog entry: value, stack, durability/fuel, and acquisition rules.',
    usage: '!iteminfo <itemId>',
    permission: 'player',
    cooldownMs: 1000,
    handler: iteminfo,
  },
  {
    name: 'compare',
    aliases: [],
    category: 'inventory',
    description: 'Compare two catalog items by value, stack, category, and durability/fuel.',
    usage: '!compare <itemA> <itemB>',
    permission: 'player',
    cooldownMs: 1000,
    handler: compare,
  },
  {
    name: 'itemsearch',
    aliases: ['finditem'],
    category: 'inventory',
    description: 'Search the item catalog by ID, name, or category.',
    usage: '!itemsearch <query>',
    permission: 'player',
    cooldownMs: 1000,
    handler: itemsearch,
  },
  { name: 'item', category: 'inventory', description: 'Inventory info.', usage: '!inventoryinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !inventory.'); return { ok: true }; } },
  { name: 'discard', category: 'inventory', description: 'Use item info.', usage: '!useinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !use <item>.'); return { ok: true }; } },
  { name: 'storage', category: 'inventory', description: 'Drop item info.', usage: '!dropinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !drop <item>.'); return { ok: true }; } },
  { name: 'stash', category: 'inventory', description: 'Repair info.', usage: '!repairinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !repair <item>.'); return { ok: true }; } },
  { name: 'materials', category: 'inventory', description: 'Crafting info.', usage: '!craftinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !craft <recipe>.'); return { ok: true }; } },
  { name: 'combine', category: 'inventory', description: 'Recipes info.', usage: '!recipesinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !recipes.'); return { ok: true }; } },
  { name: 'recycle', category: 'inventory', description: 'Item details info.', usage: '!iteminfo2 <item>', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !iteminfo <item>.'); return { ok: true }; } },
  { name: 'dismantleitem', category: 'inventory', description: 'Item value info.', usage: '!valueinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !value <item>.'); return { ok: true }; } },
  { name: 'itemupgrade', category: 'inventory', description: 'Wishlist info.', usage: '!wishlistinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !wishlist.'); return { ok: true }; } },
  { name: 'durability', category: 'inventory', description: 'Sell info.', usage: '!sellinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !sellitem <item>.'); return { ok: true }; } },
  { name: 'consumables', category: 'inventory', description: 'consumables info.', usage: '!consumables', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('consumables coming soon.'); return { ok:true }; } },
  { name: 'cards', category: 'inventory', description: 'cards info.', usage: '!cards', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('cards coming soon.'); return { ok:true }; } },
  { name: 'cardinfo', category: 'inventory', description: 'cardinfo info.', usage: '!cardinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('cardinfo coming soon.'); return { ok:true }; } },
  { name: 'cardcombine', category: 'inventory', description: 'cardcombine info.', usage: '!cardcombine', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('cardcombine coming soon.'); return { ok:true }; } },
  { name: 'cardcollection', category: 'inventory', description: 'cardcollection info.', usage: '!cardcollection', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('cardcollection coming soon.'); return { ok:true }; } },
];