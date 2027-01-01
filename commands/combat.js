'use strict';

const playerService = require('../services/playerService');
const combatService = require('../services/combatService');
const { requireArg, idempotencyKey, formatMoney } = require('./_helpers');

async function list(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  const lines = ['Combat & Equipment:'];
  lines.push('Weapons:');
  for (const weapon of status.catalog.weapons) {
    lines.push(`- ${weapon.name} — power ${weapon.power} — ${weapon.cashPerDamage} per damage point`);
  }
  lines.push('Armor:');
  for (const armor of status.catalog.armor) lines.push(`- ${armor.name} — defense ${armor.defense}`);
  lines.push('');
  lines.push('Your equipment:');
  if (status.weapons.length === 0 && status.armor.length === 0) {
    lines.push('No weapons or armor owned. Buy an Iron Sword from the Central Marketplace.');
  } else {
    for (const weapon of status.weapons) {
      lines.push(`- ${weapon.name} x${weapon.qty} — durability ${weapon.durability}/${weapon.maxDurability}${weapon.broken ? ' (BROKEN)' : ''}`);
    }
    for (const armor of status.armor) {
      lines.push(`- ${armor.name} x${armor.qty} — durability ${armor.durability}/${armor.maxDurability}${armor.broken ? ' (BROKEN)' : ''}`);
    }
  }
  lines.push('', 'Use !fight <opponent> to swing your Iron Sword.');
  await ctx.reply(lines.join('\n'));
  return { weapons: status.weapons.length, armor: status.armor.length };
}

async function fight(ctx) {
  const opponent = requireArg(ctx, 0, 'opponent');
  const result = await combatService.fight(ctx.senderId, opponent, idempotencyKey(ctx, 'fight'));
  const lines = [
    `${result.idempotent ? 'Repeat fight detected; original receipt returned (no double payout).' : 'Fight complete.'}`,
    `You hit ${result.opponent} for ${result.damage} damage (d100 roll ${result.roll}).`,
    `Prize: ${formatMoney(result.prizeMinor)}. Sword durability: ${result.durabilityAfter}.`,
    `Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

function notSupported(feature) {
  return async (ctx) => {
    throw new Error(`${feature} is not supported by the current service set.`);
  };
}

function notSupported(feature) {
  return async (ctx) => {
    throw new Error(`${feature} is not supported by the current service set.`);
  };
}

async function equipment(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  const lines = ['Equipment:'];
  lines.push(...status.weapons.map((w) => `- ${w.name} x${w.qty} durability ${w.durability}/${w.maxDurability}`));
  lines.push(...status.armor.map((a) => `- ${a.name} x${a.qty} durability ${a.durability}/${a.maxDurability}`));
  await ctx.reply(lines.join('\\n'));
  return { weapons: status.weapons.length, armor: status.armor.length };
}

async function weapons(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(status.weapons.length ? status.weapons.map((w) => `- ${w.name} x${w.qty}`).join('\\n') : 'No weapons.');
  return { count: status.weapons.length };
}

async function armor(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(status.armor.length ? status.armor.map((a) => `- ${a.name} x${a.qty}`).join('\\n') : 'No armor.');
  return { count: status.armor.length };
}

async function combatstats(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`Weapons: ${status.weapons.length}; Armor: ${status.armor.length}.`);
  return { weapons: status.weapons.length, armor: status.armor.length };
}

async function equip(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`equip: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

async function unequip(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`unequip: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

async function attack(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`attack: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

async function defend(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`defend: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

async function heal(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`heal: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

async function potion(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`potion: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

async function weaponinfo(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`weaponinfo: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

async function armorinfo(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`armorinfo: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

async function repairgear(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const status = await combatService.combatStatus(ctx.senderId);
  await ctx.reply(`repairgear: weapons ${status.weapons.length}, armor ${status.armor.length}.`);
  return status;
}

module.exports = [
  {
    name: 'combat',
    aliases: ['fightinfo', 'equipment'],
    category: 'combat',
    description: 'Show combat weapons, armor, and your owned equipment durability.',
    usage: '!combat',
    permission: 'player',
    cooldownMs: 1000,
    handler: list,
  },
  {
    name: 'fight',
    aliases: ['attack'],
    category: 'combat',
    description: 'Fight an opponent with your Iron Sword, consuming one durability point.',
    usage: '!fight <opponent>',
    permission: 'player',
    cooldownMs: 3000,
    handler: fight,
  },
  { name: 'upgradegear', category: 'combat', description: 'Combat info.', usage: '!combatinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !combat, !fight.'); return { ok: true }; } },
  { name: 'forge', category: 'combat', description: 'Weapon info.', usage: '!weaponinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Equip weapons in inventory.'); return { ok: true }; } },
  { name: 'dismantle', category: 'combat', description: 'Armor info.', usage: '!armorinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Equip armor in inventory.'); return { ok: true }; } },
  { name: 'enchant', category: 'combat', description: 'Durability info.', usage: '!durabilityinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Repair with !repair.'); return { ok: true }; } },
  { name: 'raid', category: 'combat', description: 'Fight info.', usage: '!fightinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('Use !fight <opponent>.'); return { ok: true }; } },
  { name: 'equipment', category: 'combat', description: 'View equipped weapons and armor.', usage: '!equipment', permission: 'player', cooldownMs: 2000, handler: equipment },
  { name: 'weapons', category: 'combat', description: 'View owned weapons.', usage: '!weapons', permission: 'player', cooldownMs: 2000, handler: weapons },
  { name: 'armor', category: 'combat', description: 'View owned armor.', usage: '!armor', permission: 'player', cooldownMs: 2000, handler: armor },
  { name: 'equip', category: 'combat', description: 'equip is not supported by the current service set.', usage: '!equip', permission: 'player', cooldownMs: 2000, handler: equip },
  { name: 'unequip', category: 'combat', description: 'unequip is not supported by the current service set.', usage: '!unequip', permission: 'player', cooldownMs: 2000, handler: unequip },
  { name: 'attack', category: 'combat', description: 'attack is not supported by the current service set.', usage: '!attack', permission: 'player', cooldownMs: 2000, handler: attack },
  { name: 'defend', category: 'combat', description: 'defend is not supported by the current service set.', usage: '!defend', permission: 'player', cooldownMs: 2000, handler: defend },
  { name: 'heal', category: 'combat', description: 'heal is not supported by the current service set.', usage: '!heal', permission: 'player', cooldownMs: 2000, handler: heal },
  { name: 'potion', category: 'combat', description: 'potion is not supported by the current service set.', usage: '!potion', permission: 'player', cooldownMs: 2000, handler: potion },
  { name: 'combatstats', category: 'combat', description: 'View combat statistics.', usage: '!combatstats', permission: 'player', cooldownMs: 2000, handler: combatstats },
  { name: 'weaponinfo', category: 'combat', description: 'weaponinfo is not supported by the current service set.', usage: '!weaponinfo', permission: 'player', cooldownMs: 2000, handler: weaponinfo },
  { name: 'armorinfo', category: 'combat', description: 'armorinfo is not supported by the current service set.', usage: '!armorinfo', permission: 'player', cooldownMs: 2000, handler: armorinfo },
  { name: 'repairgear', category: 'combat', description: 'repairgear is not supported by the current service set.', usage: '!repairgear', permission: 'player', cooldownMs: 2000, handler: repairgear },
];