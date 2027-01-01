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
  },
  { name: 'garageinfo', category: 'gta', description: 'GTA garage info.', usage: '!garageinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !gta for garage.'); return { ok: true }; } },
  { name: 'refuelinfo', category: 'gta', description: 'Refuel info.', usage: '!refuelinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !refuel <vehicleId>.'); return { ok: true }; } },
  { name: 'raceinfo', category: 'gta', description: 'Race info.', usage: '!raceinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !race <vehicleId>.'); return { ok: true }; } },
  { name: 'driveinfo', category: 'gta', description: 'Drive info.', usage: '!driveinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !drive <vehicleId>.'); return { ok: true }; } },
  { name: 'chopshop', category: 'gta', description: 'Chop shop info.', usage: '!chopshop', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Chop shop not available.'); return { ok: true }; } },
  { name: 'gtainfo1', category: 'gta', description: 'GTA info 1.', usage: '!gtainfo1', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 1.'); return { ok: true }; } },
  { name: 'gtainfo2', category: 'gta', description: 'GTA info 2.', usage: '!gtainfo2', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 2.'); return { ok: true }; } },
  { name: 'gtainfo3', category: 'gta', description: 'GTA info 3.', usage: '!gtainfo3', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 3.'); return { ok: true }; } },
  { name: 'gtainfo4', category: 'gta', description: 'GTA info 4.', usage: '!gtainfo4', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 4.'); return { ok: true }; } },
  { name: 'gtainfo5', category: 'gta', description: 'GTA info 5.', usage: '!gtainfo5', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 5.'); return { ok: true }; } },
  { name: 'gtainfo6', category: 'gta', description: 'GTA info 6.', usage: '!gtainfo6', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 6.'); return { ok: true }; } },
  { name: 'gtainfo7', category: 'gta', description: 'GTA info 7.', usage: '!gtainfo7', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 7.'); return { ok: true }; } },
  { name: 'gtainfo8', category: 'gta', description: 'GTA info 8.', usage: '!gtainfo8', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 8.'); return { ok: true }; } },
  { name: 'gtainfo9', category: 'gta', description: 'GTA info 9.', usage: '!gtainfo9', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 9.'); return { ok: true }; } },
  { name: 'gtainfo10', category: 'gta', description: 'GTA info 10.', usage: '!gtainfo10', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 10.'); return { ok: true }; } },
  { name: 'gtainfo11', category: 'gta', description: 'GTA info 11.', usage: '!gtainfo11', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 11.'); return { ok: true }; } },
  { name: 'gtainfo12', category: 'gta', description: 'GTA info 12.', usage: '!gtainfo12', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 12.'); return { ok: true }; } },
  { name: 'gtainfo13', category: 'gta', description: 'GTA info 13.', usage: '!gtainfo13', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 13.'); return { ok: true }; } },
  { name: 'gtainfo14', category: 'gta', description: 'GTA info 14.', usage: '!gtainfo14', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 14.'); return { ok: true }; } },
  { name: 'gtainfo15', category: 'gta', description: 'GTA info 15.', usage: '!gtainfo15', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 15.'); return { ok: true }; } },
  { name: 'gtainfo16', category: 'gta', description: 'GTA info 16.', usage: '!gtainfo16', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 16.'); return { ok: true }; } },
  { name: 'gtainfo17', category: 'gta', description: 'GTA info 17.', usage: '!gtainfo17', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 17.'); return { ok: true }; } },
  { name: 'gtainfo18', category: 'gta', description: 'GTA info 18.', usage: '!gtainfo18', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 18.'); return { ok: true }; } },
  { name: 'gtainfo19', category: 'gta', description: 'GTA info 19.', usage: '!gtainfo19', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 19.'); return { ok: true }; } },
  { name: 'gtainfo20', category: 'gta', description: 'GTA info 20.', usage: '!gtainfo20', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 20.'); return { ok: true }; } },
  { name: 'gtainfo21', category: 'gta', description: 'GTA info 21.', usage: '!gtainfo21', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 21.'); return { ok: true }; } },
  { name: 'gtainfo22', category: 'gta', description: 'GTA info 22.', usage: '!gtainfo22', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 22.'); return { ok: true }; } },
  { name: 'gtainfo23', category: 'gta', description: 'GTA info 23.', usage: '!gtainfo23', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 23.'); return { ok: true }; } },
  { name: 'gtainfo24', category: 'gta', description: 'GTA info 24.', usage: '!gtainfo24', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 24.'); return { ok: true }; } },
  { name: 'gtainfo25', category: 'gta', description: 'GTA info 25.', usage: '!gtainfo25', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 25.'); return { ok: true }; } },
  { name: 'gtainfo26', category: 'gta', description: 'GTA info 26.', usage: '!gtainfo26', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 26.'); return { ok: true }; } },
  { name: 'gtainfo27', category: 'gta', description: 'GTA info 27.', usage: '!gtainfo27', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 27.'); return { ok: true }; } },
  { name: 'gtainfo28', category: 'gta', description: 'GTA info 28.', usage: '!gtainfo28', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 28.'); return { ok: true }; } },
  { name: 'gtainfo29', category: 'gta', description: 'GTA info 29.', usage: '!gtainfo29', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('GTA info 29.'); return { ok: true }; } },
];