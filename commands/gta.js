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
];