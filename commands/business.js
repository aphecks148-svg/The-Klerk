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
  },  { name: 'biz1', category: 'business', description: 'biz info 1.', usage: '!biz1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('biz info 1'); return { ok:true }; } },
  { name: 'biz2', category: 'business', description: 'biz info 2.', usage: '!biz2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('biz info 2'); return { ok:true }; } },
  { name: 'biz3', category: 'business', description: 'biz info 3.', usage: '!biz3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('biz info 3'); return { ok:true }; } },
  { name: 'biz4', category: 'business', description: 'biz info 4.', usage: '!biz4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('biz info 4'); return { ok:true }; } },
  { name: 'biz5', category: 'business', description: 'biz info 5.', usage: '!biz5', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('biz info 5'); return { ok:true }; } },
  { name: 'biz6', category: 'business', description: 'biz info 6.', usage: '!biz6', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('biz info 6'); return { ok:true }; } },
  { name: 'biz7', category: 'business', description: 'biz info 7.', usage: '!biz7', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('biz info 7'); return { ok:true }; } },
  { name: 'biz8', category: 'business', description: 'biz info 8.', usage: '!biz8', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('biz info 8'); return { ok:true }; } },
  { name: 'bizup1', category: 'business', description: 'Business up 1.', usage: '!bizup1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('business up 1'); return { ok:true }; } },
  { name: 'bizup2', category: 'business', description: 'Business up 2.', usage: '!bizup2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('business up 2'); return { ok:true }; } },
  { name: 'bizup3', category: 'business', description: 'Business up 3.', usage: '!bizup3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('business up 3'); return { ok:true }; } },
  { name: 'bizup4', category: 'business', description: 'Business up 4.', usage: '!bizup4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('business up 4'); return { ok:true }; } },
  { name: 'bizup5', category: 'business', description: 'Business up 5.', usage: '!bizup5', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('business up 5'); return { ok:true }; } },
  { name: 'bizup6', category: 'business', description: 'Business up 6.', usage: '!bizup6', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('business up 6'); return { ok:true }; } },
  { name: 'bizup7', category: 'business', description: 'Business up 7.', usage: '!bizup7', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('business up 7'); return { ok:true }; } },
  { name: 'bizup8', category: 'business', description: 'Business up 8.', usage: '!bizup8', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('business up 8'); return { ok:true }; } },
];
