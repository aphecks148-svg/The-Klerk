'use strict';

const playerService = require('../services/playerService');
const natureService = require('../services/natureService');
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
  { name: 'natureinfo', category: 'nature', description: 'Nature info.', usage: '!natureinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !nature.'); return { ok: true }; } },
  { name: 'gatherinfo', category: 'nature', description: 'Gather info.', usage: '!gatherinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !gather <resource>.'); return { ok: true }; } },
  { name: 'resourceinfo', category: 'nature', description: 'Resource info.', usage: '!resourceinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Resources: wood, stone, etc.'); return { ok: true }; } },
  { name: 'cooldowninfo', category: 'nature', description: 'Cooldown info.', usage: '!cooldowninfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Gather has cooldowns.'); return { ok: true }; } },
  { name: 'yieldinfo', category: 'nature', description: 'Yield info.', usage: '!yieldinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Yields vary.'); return { ok: true }; } },
];