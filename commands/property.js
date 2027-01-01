'use strict';

const playerService = require('../services/playerService');
const property = require('../services/propertyService');
const { requireArg, idempotencyKey, formatMoney } = require('./_helpers');

function catalogLines(catalog, owned) {
  const lines = ['Properties & Real Estate catalog:'];
  for (const entry of catalog) {
    lines.push(
      `!buyproperty ${entry.id} — ${entry.name} — entry ${entry.purchaseCost} — level-1 income ${entry.incomePerHourLevel1}/h — max level ${entry.maxLevel}`,
    );
  }
  if (owned.length === 0) {
    lines.push('');
    lines.push('You own no properties yet.');
  } else {
    lines.push('');
    lines.push('Your properties:');
    for (const asset of owned) {
      lines.push(
        `- ${asset.name} (level ${asset.level}/${asset.maxLevel}) — income ${asset.incomePerHour}/h — invested ${asset.invested} — next upgrade ${asset.nextUpgradeCost || 'max'}`,
      );
    }
  }
  return lines;
}

async function list(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const catalog = property.listPropertyCatalog();
  const owned = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(catalogLines(catalog, owned).join('\n'));
  return { catalog: catalog.length, owned: owned.length };
}

async function buy(ctx) {
  const propertyId = requireArg(ctx, 0, 'propertyId').toLowerCase();
  const result = await property.buyProperty(ctx.senderId, propertyId, {
    idempotencyKey: idempotencyKey(ctx, 'buyproperty'),
  });
  const lines = [
    `${result.idempotent ? 'Repeat purchase detected; original receipt returned (no double charge).' : 'Property purchased.'}`,
    `${result.name} is level ${result.level}/${result.maxLevel}.`,
    `Paid ${formatMoney(result.costMinor)}. Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

async function upgrade(ctx) {
  const propertyId = requireArg(ctx, 0, 'propertyId').toLowerCase();
  const result = await property.upgradeProperty(ctx.senderId, propertyId, {
    idempotencyKey: idempotencyKey(ctx, 'upproperty'),
  });
  const lines = [
    `${result.idempotent ? 'Repeat upgrade detected; original receipt returned (no double charge).' : 'Property upgraded.'}`,
    `${result.name} is now level ${result.level}/${result.maxLevel}.`,
    `Paid ${formatMoney(result.costMinor)}. Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

async function collect(ctx) {
  const propertyId = requireArg(ctx, 0, 'propertyId').toLowerCase();
  const result = await property.collectProperty(ctx.senderId, propertyId, { now: new Date() });
  if (result.alreadyCollected) {
    await ctx.reply(`Nothing to collect for ${propertyId} yet. Income accrues over time.`);
    return result;
  }
  const lines = [
    `Collected ${result.income} from ${propertyId} for ${result.hours} hour(s).`,
    `Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  if (result.idempotent) lines.unshift('Repeat collection detected; original receipt returned (no double credit).');
  await ctx.reply(lines.join('\n'));
  return result;
}

module.exports = [
  {
    name: 'property',
    aliases: ['props', 'realestate'],
    category: 'property',
    description: 'Show the Properties & Real Estate catalog and your owned properties.',
    usage: '!property',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'buyproperty',
    aliases: ['buyprop'],
    category: 'property',
    description: 'Buy one property type. One property per type per player.',
    usage: '!buyproperty <propertyId>',
    permission: 'player',
    cooldownMs: 3000,
    handler: buy,
  },
  {
    name: 'upproperty',
    aliases: ['upgradeproperty'],
    category: 'property',
    description: 'Upgrade an owned property one level, up to the level-50 ceiling.',
    usage: '!upproperty <propertyId>',
    permission: 'player',
    cooldownMs: 3000,
    handler: upgrade,
  },
  {
    name: 'collectproperty',
    aliases: ['collectprop'],
    category: 'property',
    description: 'Collect capped property income accrued since the last collection.',
    usage: '!collectproperty <propertyId>',
    permission: 'player',
    cooldownMs: 2000,
    handler: collect,
  },
  { name: 'propertyinfo', category: 'property', description: 'Property info.', usage: '!propertyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !property.'); return { ok: true }; } },
  { name: 'buypropertyinfo', category: 'property', description: 'Buy property info.', usage: '!buypropertyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !buyproperty.'); return { ok: true }; } },
  { name: 'uppropertyinfo', category: 'property', description: 'Upgrade property info.', usage: '!uppropertyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !upproperty.'); return { ok: true }; } },
  { name: 'collectpropertyinfo', category: 'property', description: 'Collect property info.', usage: '!collectpropertyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !collectproperty.'); return { ok: true }; } },
  { name: 'rentinfo', category: 'property', description: 'Rent info.', usage: '!rentinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Properties generate rent.'); return { ok: true }; } },
];