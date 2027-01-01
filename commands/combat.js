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
  { name: 'equipment', category: 'combat', description: 'equipment info.', usage: '!equipment', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('equipment coming soon.'); return { ok:true }; } },
  { name: 'weapons', category: 'combat', description: 'weapons info.', usage: '!weapons', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('weapons coming soon.'); return { ok:true }; } },
  { name: 'armor', category: 'combat', description: 'armor info.', usage: '!armor', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('armor coming soon.'); return { ok:true }; } },
  { name: 'equip', category: 'combat', description: 'equip info.', usage: '!equip', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('equip coming soon.'); return { ok:true }; } },
  { name: 'unequip', category: 'combat', description: 'unequip info.', usage: '!unequip', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('unequip coming soon.'); return { ok:true }; } },
  { name: 'attack', category: 'combat', description: 'attack info.', usage: '!attack', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('attack coming soon.'); return { ok:true }; } },
  { name: 'defend', category: 'combat', description: 'defend info.', usage: '!defend', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('defend coming soon.'); return { ok:true }; } },
  { name: 'heal', category: 'combat', description: 'heal info.', usage: '!heal', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('heal coming soon.'); return { ok:true }; } },
  { name: 'potion', category: 'combat', description: 'potion info.', usage: '!potion', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('potion coming soon.'); return { ok:true }; } },
  { name: 'combatstats', category: 'combat', description: 'combatstats info.', usage: '!combatstats', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('combatstats coming soon.'); return { ok:true }; } },
  { name: 'weaponinfo', category: 'combat', description: 'weaponinfo info.', usage: '!weaponinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('weaponinfo coming soon.'); return { ok:true }; } },
  { name: 'armorinfo', category: 'combat', description: 'armorinfo info.', usage: '!armorinfo', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('armorinfo coming soon.'); return { ok:true }; } },
  { name: 'repairgear', category: 'combat', description: 'repairgear info.', usage: '!repairgear', permission: 'player', cooldownMs: 500, handler: async (ctx) => { await ctx.reply('repairgear coming soon.'); return { ok:true }; } },
];