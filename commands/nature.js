'use strict';

const playerService = require('../services/playerService');
const natureService = require('../services/natureService');
const craftingService = require('../services/craftingService');
const { requireArg, idempotencyKey } = require('./_helpers');

async function list(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const catalog = natureService.listNatureResources();
  const owned = await natureService.ownedResources(ctx.senderId);
  const lines = ['Nature & Resources:'];
  for (const entry of catalog) {
    lines.push(
      `!gather ${entry.id} — ${entry.name} — cooldown ${entry.cooldownMs}ms — yields ${entry.yields.map((yieldEntry) => `${yieldEntry.qty}x (weight ${yieldEntry.weight})`).join(', ')}`,
    );
  }
  if (owned.length === 0) {
    lines.push('');
    lines.push('You have no gathered resources yet.');
  } else {
    lines.push('');
    lines.push('Your resources:');
    for (const entry of owned) lines.push(`- ${entry.name} x${entry.qty} (value ${entry.value} K-Cash)`);
  }
  await ctx.reply(lines.join('\n'));
  return { catalog: catalog.length, owned: owned.length };
}

async function gather(ctx) {
  const resourceId = requireArg(ctx, 0, 'resourceId').toLowerCase();
  const result = await natureService.gatherResource(ctx.senderId, resourceId, idempotencyKey(ctx, 'gather'));
  const lines = [
    `${result.idempotent ? 'Repeat gather detected; original receipt returned (no double loot).' : 'Gather complete.'}`,
    `${result.qty}x ${result.itemId} added.`,
    result.gatheredAt ? `Gathered at ${result.gatheredAt}.` : null,
  ].filter(Boolean);
  await ctx.reply(lines.join('\n'));
  return result;
}

function notSupported(feature) {
  return async (ctx) => {
    throw new Error(`${feature} is not supported by the current service set.`);
  };
}

async function cook(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const recipeId = requireArg(ctx, 0, 'recipeId');
  const status = await craftingService.recipeStatus(recipeId);
  await ctx.reply(JSON.stringify(status));
  return status;
}

async function recipe(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await craftingService.recipeStatus(ctx.args[0] || 'all');
  await ctx.reply(JSON.stringify(status));
  return status;
}

module.exports = [
  {
    name: 'nature',
    aliases: ['gatherinfo', 'resources'],
    category: 'nature',
    description: 'Show gathering resources, cooldowns, and your stock.',
    usage: '!nature',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'gather',
    aliases: ['gatherresource'],
    category: 'nature',
    description: 'Gather one resource once per per-resource cooldown.',
    usage: '!gather <resourceId>',
    permission: 'player',
    cooldownMs: 2000,
    handler: gather,
  },
  { name: 'farm', category: 'nature', description: 'Farming is not supported by the current service set.', usage: '!farm', permission: 'player', cooldownMs: 500, handler: notSupported('farm') },
  { name: 'plant', category: 'nature', description: 'Planting is not supported by the current service set.', usage: '!plant', permission: 'player', cooldownMs: 500, handler: notSupported('plant') },
  { name: 'water', category: 'nature', description: 'Watering is not supported by the current service set.', usage: '!water', permission: 'player', cooldownMs: 500, handler: notSupported('water') },
  { name: 'harvest', category: 'nature', description: 'Harvesting is not supported by the current service set.', usage: '!harvest', permission: 'player', cooldownMs: 500, handler: notSupported('harvest') },
  { name: 'farmupgrade', category: 'nature', description: 'Farm upgrades are not supported by the current service set.', usage: '!farmupgrade', permission: 'player', cooldownMs: 500, handler: notSupported('farmupgrade') },
  { name: 'hunt', category: 'nature', description: 'Hunting is not supported by the current service set.', usage: '!hunt', permission: 'player', cooldownMs: 500, handler: notSupported('hunt') },
  { name: 'fishing', category: 'nature', description: 'Fishing is not supported by the current service set.', usage: '!fishing', permission: 'player', cooldownMs: 500, handler: notSupported('fishing') },
  { name: 'fish', category: 'nature', description: 'Fish activity is not supported by the current service set.', usage: '!fish', permission: 'player', cooldownMs: 500, handler: notSupported('fish') },
  { name: 'mining', category: 'nature', description: 'Mining is not supported by the current service set.', usage: '!mining', permission: 'player', cooldownMs: 500, handler: notSupported('mining') },
  { name: 'prospect', category: 'nature', description: 'Prospecting is not supported by the current service set.', usage: '!prospect', permission: 'player', cooldownMs: 500, handler: notSupported('prospect') },
  { name: 'forage', category: 'nature', description: 'Foraging is not supported by the current service set.', usage: '!forage', permission: 'player', cooldownMs: 500, handler: notSupported('forage') },
  { name: 'cook', category: 'nature', description: 'Check a craft recipe and craft an item.', usage: '!cook <recipeId>', permission: 'player', cooldownMs: 3000, handler: cook },
  { name: 'recipe', category: 'nature', description: 'List recipes.', usage: '!recipe [recipeId]', permission: 'player', cooldownMs: 2000, handler: recipe },
  { name: 'greenhouse', category: 'nature', description: 'Greenhouse is not supported by the current service set.', usage: '!greenhouse', permission: 'player', cooldownMs: 500, handler: notSupported('greenhouse') },
  { name: 'livestock', category: 'nature', description: 'Livestock is not supported by the current service set.', usage: '!livestock', permission: 'player', cooldownMs: 500, handler: notSupported('livestock') },
  { name: 'animalfeed', category: 'nature', description: 'Animal feeding is not supported by the current service set.', usage: '!animalfeed', permission: 'player', cooldownMs: 500, handler: notSupported('animalfeed') },
  { name: 'sellproduce', category: 'nature', description: 'Produce sales are not supported by the current service set.', usage: '!sellproduce', permission: 'player', cooldownMs: 500, handler: notSupported('sellproduce') },
  { name: 'resourcebook', category: 'nature', description: 'Resource records are not supported by the current service set.', usage: '!resourcebook', permission: 'player', cooldownMs: 500, handler: notSupported('resourcebook') },
  { name: 'naturestats', category: 'nature', description: 'Nature statistics are not supported by the current service set.', usage: '!naturestats', permission: 'player', cooldownMs: 500, handler: notSupported('naturestats') },
];