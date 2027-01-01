'use strict';

const playerService = require('../services/playerService');
const business = require('../services/businessService');
const { requireArg, idempotencyKey, formatMoney } = require('./_helpers');

function catalogLines(catalog, owned) {
  const lines = ['Business Empire catalog:'];
  for (const entry of catalog) {
    lines.push(
      `!buybusiness ${entry.id} — ${entry.name} — entry ${entry.purchaseCost} — level-1 income ${entry.incomePerHourLevel1}/h — max level ${entry.maxLevel}`,
    );
  }
  if (owned.length === 0) {
    lines.push('');
    lines.push('You own no businesses yet.');
  } else {
    lines.push('');
    lines.push('Your businesses:');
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
  const catalog = business.listBusinessCatalog();
  const owned = await business.ownedBusinessList(ctx.senderId);
  await ctx.reply(catalogLines(catalog, owned).join('\n'));
  return { catalog: catalog.length, owned: owned.length };
}

async function buy(ctx) {
  const businessId = requireArg(ctx, 0, 'businessId').toLowerCase();
  const result = await business.buyBusiness(ctx.senderId, businessId, {
    idempotencyKey: idempotencyKey(ctx, 'buybusiness'),
  });
  const lines = [
    `${result.idempotent ? 'Repeat purchase detected; original receipt returned (no double charge).' : 'Business purchased.'}`,
    `${result.name} is level ${result.level}/${result.maxLevel}.`,
    `Paid ${formatMoney(result.costMinor)}. Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

async function upgrade(ctx) {
  const businessId = requireArg(ctx, 0, 'businessId').toLowerCase();
  const result = await business.upgradeBusiness(ctx.senderId, businessId, {
    idempotencyKey: idempotencyKey(ctx, 'upgradebusiness'),
  });
  const lines = [
    `${result.idempotent ? 'Repeat upgrade detected; original receipt returned (no double charge).' : 'Business upgraded.'}`,
    `${result.name} is now level ${result.level}/${result.maxLevel}.`,
    `Paid ${formatMoney(result.costMinor)}. Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

async function collect(ctx) {
  const businessId = requireArg(ctx, 0, 'businessId').toLowerCase();
  const result = await business.collectBusiness(ctx.senderId, businessId, { now: new Date() });
  if (result.alreadyCollected) {
    await ctx.reply(`Nothing to collect for ${businessId} yet. Income accrues over time.`);
    return result;
  }
  const lines = [
    `Collected ${result.income} from ${businessId} for ${result.hours} hour(s).`,
    `Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  if (result.idempotent) lines.unshift('Repeat collection detected; original receipt returned (no double credit).');
  await ctx.reply(lines.join('\n'));
  return result;
}

module.exports = [
  {
    name: 'business',
    aliases: ['biz', 'businesses'],
    category: 'business',
    description: 'Show the Business Empire catalog and your owned businesses.',
    usage: '!business',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'buybusiness',
    aliases: ['buybiz'],
    category: 'business',
    description: 'Buy one business type. One business per type per player.',
    usage: '!buybusiness <businessId>',
    permission: 'player',
    cooldownMs: 3000,
    handler: buy,
  },
  {
    name: 'upgradebusiness',
    aliases: ['upgbiz'],
    category: 'business',
    description: 'Upgrade an owned business one level, up to the level-50 ceiling.',
    usage: '!upgradebusiness <businessId>',
    permission: 'player',
    cooldownMs: 3000,
    handler: upgrade,
  },
  {
    name: 'collectbusiness',
    aliases: ['collectbiz'],
    category: 'business',
    description: 'Collect capped business income accrued since the last collection.',
    usage: '!collectbusiness <businessId>',
    permission: 'player',
    cooldownMs: 2000,
    handler: collect,
  },
  { name: 'businesses', category: 'business', description: 'Business info.', usage: '!businessinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !business.'); return { ok: true }; } },
  { name: 'mybusiness', category: 'business', description: 'Buy business info.', usage: '!buybusinessinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !buybusiness.'); return { ok: true }; } },
  { name: 'managebusiness', category: 'business', description: 'Collect info.', usage: '!collectbusinessinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !collectbusiness.'); return { ok: true }; } },
  { name: 'businessstaff', category: 'business', description: 'Upgrade info.', usage: '!upgradebusinessinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !upgradebusiness.'); return { ok: true }; } },
  { name: 'hire', category: 'business', description: 'Income info.', usage: '!incomeinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Businesses generate income.'); return { ok: true }; } },
  { name: 'fire', category: 'business', description: 'fire info.', usage: '!fire', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('fire coming soon.'); return { ok:true }; } },
  { name: 'collectincome', category: 'business', description: 'collectincome info.', usage: '!collectincome', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('collectincome coming soon.'); return { ok:true }; } },
  { name: 'businessreport', category: 'business', description: 'businessreport info.', usage: '!businessreport', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businessreport coming soon.'); return { ok:true }; } },
  { name: 'businessprofit', category: 'business', description: 'businessprofit info.', usage: '!businessprofit', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businessprofit coming soon.'); return { ok:true }; } },
  { name: 'businessexpenses', category: 'business', description: 'businessexpenses info.', usage: '!businessexpenses', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businessexpenses coming soon.'); return { ok:true }; } },
  { name: 'businessreputation', category: 'business', description: 'businessreputation info.', usage: '!businessreputation', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businessreputation coming soon.'); return { ok:true }; } },
  { name: 'businessproduction', category: 'business', description: 'businessproduction info.', usage: '!businessproduction', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businessproduction coming soon.'); return { ok:true }; } },
  { name: 'businessstock', category: 'business', description: 'businessstock info.', usage: '!businessstock', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businessstock coming soon.'); return { ok:true }; } },
  { name: 'businesssupply', category: 'business', description: 'businesssupply info.', usage: '!businesssupply', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businesssupply coming soon.'); return { ok:true }; } },
  { name: 'businessexpand', category: 'business', description: 'businessexpand info.', usage: '!businessexpand', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businessexpand coming soon.'); return { ok:true }; } },
  { name: 'businesssell', category: 'business', description: 'businesssell info.', usage: '!businesssell', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businesssell coming soon.'); return { ok:true }; } },
  { name: 'businessprestige', category: 'business', description: 'businessprestige info.', usage: '!businessprestige', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('businessprestige coming soon.'); return { ok:true }; } },
  { name: 'businessinfo2', category: 'business', description: 'Business info.', usage: '!businessinfo2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Business info.'); return { ok:true }; } },
  { name: 'businessinfo3', category: 'business', description: 'Business info.', usage: '!businessinfo3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Business info.'); return { ok:true }; } },
  { name: 'businessinfo4', category: 'business', description: 'Business info.', usage: '!businessinfo4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Business info.'); return { ok:true }; } },
];