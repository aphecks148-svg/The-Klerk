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

function notSupported(feature) {
  return async (ctx) => {
    throw new Error(`${feature} is not supported by the current service set.`);
  };
}

async function propertyportfolio(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(list.length ? list.map((p) => `- ${p.name} L${p.level}`).join('\n') : 'No properties.');
  return { count: list.length };
}

async function propertyvalue(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(list.length ? list.map((p) => `${p.name}: ${formatMoney(p.valueMinor || 0)}`).join('\n') : 'No properties.');
  return { count: list.length };
}

async function propertyincome(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  if (list.length === 0) { await ctx.reply('No properties to collect from.'); return { collected: 0 }; }
  const result = await property.collectProperty(ctx.senderId, list[0].id, idempotencyKey(ctx, 'propertyincome'));
  await ctx.reply('Collected income from '+list[0].id+'.');
  return result;
}

async function propertyupgrade(ctx) {
  const propertyId = requireArg(ctx, 0, 'propertyId');
  const result = await property.upgradeProperty(ctx.senderId, propertyId, idempotencyKey(ctx, 'propertyupgrade'));
  await ctx.reply('Upgraded '+propertyId+'.');
  return result;
}

async function evict(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`evict: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertydecorate(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertydecorate: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertyexpand(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertyexpand: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertyexpenses(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertyexpenses: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertymanage(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertymanage: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertyportfolio(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertyportfolio: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertyprestige(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertyprestige: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertyrepair(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertyrepair: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertysell(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertysell: ${list.length} propertie(s).`);
  return { count: list.length };
}

async function propertytenant(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const list = await property.ownedPropertyList(ctx.senderId);
  await ctx.reply(`propertytenant: ${list.length} propertie(s).`);
  return { count: list.length };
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
  { name: 'properties', category: 'property', description: 'Property info.', usage: '!propertyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !property.'); return { ok: true }; } },
  { name: 'myproperties', category: 'property', description: 'Buy property info.', usage: '!buypropertyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !buyproperty.'); return { ok: true }; } },
  { name: 'rent', category: 'property', description: 'Upgrade property info.', usage: '!uppropertyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !upproperty.'); return { ok: true }; } },
  { name: 'collectrent', category: 'property', description: 'Collect property info.', usage: '!collectpropertyinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !collectproperty.'); return { ok: true }; } },
  { name: 'rentinfo', category: 'property', description: 'Rent info.', usage: '!rentinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Properties generate rent.'); return { ok: true }; } },
  { name: 'propertyupgrade', category: 'property', description: 'propertyupgrade real info.', usage: '!propertyupgrade', permission: 'player', cooldownMs: 2000, handler: propertyupgrade },
  { name: 'propertyrepair', category: 'property', description: 'propertyrepair is not supported by the current service set.', usage: '!propertyrepair', permission: 'player', cooldownMs: 2000, handler: propertyrepair },
  { name: 'propertymanage', category: 'property', description: 'propertymanage is not supported by the current service set.', usage: '!propertymanage', permission: 'player', cooldownMs: 2000, handler: propertymanage },
  { name: 'propertyvalue', category: 'property', description: 'propertyvalue real info.', usage: '!propertyvalue', permission: 'player', cooldownMs: 2000, handler: propertyvalue },
  { name: 'propertyincome', category: 'property', description: 'propertyincome real info.', usage: '!propertyincome', permission: 'player', cooldownMs: 2000, handler: propertyincome },
  { name: 'propertyexpenses', category: 'property', description: 'propertyexpenses is not supported by the current service set.', usage: '!propertyexpenses', permission: 'player', cooldownMs: 2000, handler: propertyexpenses },
  { name: 'propertytenant', category: 'property', description: 'propertytenant is not supported by the current service set.', usage: '!propertytenant', permission: 'player', cooldownMs: 2000, handler: propertytenant },
  { name: 'evict', category: 'property', description: 'evict is not supported by the current service set.', usage: '!evict', permission: 'player', cooldownMs: 2000, handler: evict },
  { name: 'propertydecorate', category: 'property', description: 'propertydecorate is not supported by the current service set.', usage: '!propertydecorate', permission: 'player', cooldownMs: 2000, handler: propertydecorate },
  { name: 'propertyexpand', category: 'property', description: 'propertyexpand is not supported by the current service set.', usage: '!propertyexpand', permission: 'player', cooldownMs: 2000, handler: propertyexpand },
  { name: 'propertysell', category: 'property', description: 'Property selling is not supported by the current service set.', usage: '!propertysell', permission: 'player', cooldownMs: 2000, handler: propertysell },  { name: 'propertyportfolio', category: 'property', description: 'propertyportfolio is not supported by the current service set.', usage: '!propertyportfolio', permission: 'player', cooldownMs: 2000, handler: propertyportfolio },
  { name: 'propertyprestige', category: 'property', description: 'propertyprestige is not supported by the current service set.', usage: '!propertyprestige', permission: 'player', cooldownMs: 2000, handler: propertyprestige },
];