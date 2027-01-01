'use strict';

const playerService = require('../services/playerService');
const gtaService = require('../services/gtaService');
const { requireArg, idempotencyKey, formatMoney } = require('./_helpers');

async function list(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const vehicles = await gtaService.garage(ctx.senderId);
  const lines = ['GTA & Vehicles:'];
  if (vehicles.length === 0) {
    lines.push('No vehicles in your garage. Buy one from the Central Marketplace or earn it through play.');
  } else {
    for (const vehicle of vehicles) {
      lines.push(
        `- ${vehicle.name} (${vehicle.itemId}) — fuel ${vehicle.fuel}/${vehicle.maxFuel} — durability ${vehicle.durability}/${vehicle.maxDurability}` +
        (vehicle.fuelPerMile != null ? ` — ${vehicle.fuelPerMile} fuel/mile — ${vehicle.cashPerMileMinor} minor/mile` : ''),
      );
    }
  }
  lines.push('', 'Use !drive <vehicleId> <miles> or !race <vehicleId>.');
  await ctx.reply(lines.join('\n'));
  return { vehicles: vehicles.length };
}

async function drive(ctx) {
  const vehicleId = requireArg(ctx, 0, 'vehicleId').toLowerCase();
  const rawMiles = requireArg(ctx, 1, 'miles');
  if (!/^\d+$/.test(rawMiles)) throw new Error('Miles must be a positive whole number.');
  const miles = Number(rawMiles);
  const result = await gtaService.driveVehicle(ctx.senderId, vehicleId, miles, idempotencyKey(ctx, 'drive'), new Date());
  const lines = [
    `${result.idempotent ? 'Repeat drive detected; original receipt returned (no double payout).' : 'Drive complete.'}`,
    `${result.miles} mile(s) in ${result.vehicleId}.`,
    `Earned ${formatMoney(result.earnedMinor)}. Fuel left: ${result.fuelAfter}.`,
    `Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

async function race(ctx) {
  const vehicleId = requireArg(ctx, 0, 'vehicleId').toLowerCase();
  const result = await gtaService.race(ctx.senderId, vehicleId, idempotencyKey(ctx, 'race'));
  const lines = [
    `${result.idempotent ? 'Repeat race detected; original receipt returned (no double payout).' : 'Race complete.'}`,
    `Prize: ${formatMoney(result.prizeMinor)}. Fuel left: ${result.fuelAfter}.`,
    `Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

module.exports = [
  {
    name: 'gta',
    aliases: ['garage', 'vehicles'],
    category: 'gta',
    description: 'Show your vehicles, fuel, durability, and driving rates.',
    usage: '!gta',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'drive',
    aliases: ['drivevehicle'],
    category: 'gta',
    description: 'Drive a vehicle a set number of miles, consuming fuel and earning cash.',
    usage: '!drive <vehicleId> <miles>',
    permission: 'player',
    cooldownMs: 3000,
    handler: drive,
  },
  {
    name: 'race',
    aliases: ['racer'],
    category: 'gta',
    description: 'Race a vehicle for one weighted prize, consuming fuel.',
    usage: '!race <vehicleId>',
    permission: 'player',
    cooldownMs: 5000,
    handler: race,
  },  { name: 'gta1', category: 'gta', description: 'gta info 1.', usage: '!gta1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 1'); return { ok:true }; } },
  { name: 'gta2', category: 'gta', description: 'gta info 2.', usage: '!gta2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 2'); return { ok:true }; } },
  { name: 'gta3', category: 'gta', description: 'gta info 3.', usage: '!gta3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 3'); return { ok:true }; } },
  { name: 'gta4', category: 'gta', description: 'gta info 4.', usage: '!gta4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 4'); return { ok:true }; } },
  { name: 'gta5', category: 'gta', description: 'gta info 5.', usage: '!gta5', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 5'); return { ok:true }; } },
  { name: 'gta6', category: 'gta', description: 'gta info 6.', usage: '!gta6', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 6'); return { ok:true }; } },
  { name: 'gta7', category: 'gta', description: 'gta info 7.', usage: '!gta7', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 7'); return { ok:true }; } },
  { name: 'gta8', category: 'gta', description: 'gta info 8.', usage: '!gta8', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 8'); return { ok:true }; } },
  { name: 'gta9', category: 'gta', description: 'gta info 9.', usage: '!gta9', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 9'); return { ok:true }; } },
  { name: 'gta10', category: 'gta', description: 'gta info 10.', usage: '!gta10', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 10'); return { ok:true }; } },
  { name: 'gta11', category: 'gta', description: 'gta info 11.', usage: '!gta11', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 11'); return { ok:true }; } },
  { name: 'gta12', category: 'gta', description: 'gta info 12.', usage: '!gta12', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 12'); return { ok:true }; } },
  { name: 'gta13', category: 'gta', description: 'gta info 13.', usage: '!gta13', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 13'); return { ok:true }; } },
  { name: 'gta14', category: 'gta', description: 'gta info 14.', usage: '!gta14', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 14'); return { ok:true }; } },
  { name: 'gta15', category: 'gta', description: 'gta info 15.', usage: '!gta15', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 15'); return { ok:true }; } },
  { name: 'gta16', category: 'gta', description: 'gta info 16.', usage: '!gta16', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 16'); return { ok:true }; } },
  { name: 'gta17', category: 'gta', description: 'gta info 17.', usage: '!gta17', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('gta info 17'); return { ok:true }; } },
];
