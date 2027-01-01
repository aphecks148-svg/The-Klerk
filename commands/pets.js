'use strict';

const playerService = require('../services/playerService');
const petService = require('../services/petService');
const { requireArg, idempotencyKey, formatMoney } = require('./_helpers');

function catalogLines(catalog, owned) {
  const lines = ['Pets & Companions catalog:'];
  for (const pet of catalog) {
    lines.push(
      `!adoptpet ${pet.id} — ${pet.name} — adoption ${pet.adoptionCost} — feed ${pet.feedCost}/meal — ${pet.feedXp} XP/meal — max ${pet.maxLevel}`,
    );
  }
  if (owned.length === 0) {
    lines.push('');
    lines.push('You own no pets yet.');
  } else {
    lines.push('');
    lines.push('Your pets:');
    for (const pet of owned) {
      lines.push(
        `- ${pet.name} (level ${pet.level}/${pet.maxLevel}) — ${pet.xp}/${pet.xpToNext} XP — invested ${pet.invested} — feed ${pet.feedCost}`,
      );
    }
  }
  return lines;
}

async function pets(ctx) {
  await playerService.ensurePlayer(ctx.senderId, '');
  const catalog = petService.listPetCatalog();
  const owned = await petService.ownedPets(ctx.senderId);
  await ctx.reply(catalogLines(catalog, owned).join('\n'));
  return { catalog: catalog.length, owned: owned.length };
}

async function adopt(ctx) {
  const petId = requireArg(ctx, 0, 'petId').toLowerCase();
  const result = await petService.adoptPet(ctx.senderId, petId, idempotencyKey(ctx, 'adoptpet'));
  const lines = [
    `${result.idempotent ? 'Repeat adoption detected; original receipt returned (no double charge).' : 'Pet adopted.'}`,
    `${result.name} is now level ${result.level}/${result.maxLevel}.`,
    `Paid ${formatMoney(result.costMinor)}. Wallet now: ${formatMoney(result.balanceAfterMinor)}.`,
  ];
  await ctx.reply(lines.join('\n'));
  return result;
}

async function feed(ctx) {
  const petId = requireArg(ctx, 0, 'petId').toLowerCase();
  const result = await petService.feedPet(ctx.senderId, petId, idempotencyKey(ctx, 'feedpet'));
  const lines = [
    `${result.idempotent ? 'Repeat feed detected; original receipt returned (no double charge).' : 'Pet fed.'}`,
    `${result.name}: ${result.xp}/${result.xpToNext} XP at level ${result.level}/${result.maxLevel}.`,
  ];
  if (result.levelsGained > 0) lines.push(`Leveled up ${result.levelsGained} time(s)!`);
  lines.push(`Paid ${formatMoney(result.costMinor)}. Wallet now: ${formatMoney(result.balanceAfterMinor)}.`);
  await ctx.reply(lines.join('\n'));
  return result;
}

module.exports = [
  {
    name: 'pets',
    aliases: ['companions', 'petslist'],
    category: 'pets',
    description: 'Show the pet catalog and your owned companions.',
    usage: '!pets',
    permission: 'player',
    cooldownMs: 1000,
    handler: pets,
  },
  {
    name: 'adoptpet',
    aliases: ['adopt'],
    category: 'pets',
    description: 'Buy and adopt one pet type. One pet per type per player.',
    usage: '!adoptpet <petId>',
    permission: 'player',
    cooldownMs: 3000,
    handler: adopt,
  },
  {
    name: 'feedpet',
    aliases: ['feed'],
    category: 'pets',
    description: 'Feed an owned pet to earn XP and raise its level toward 25.',
    usage: '!feedpet <petId>',
    permission: 'player',
    cooldownMs: 2000,
    handler: feed,
  },
];