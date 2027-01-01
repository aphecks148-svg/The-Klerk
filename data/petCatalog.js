'use strict';

const { formatMinor } = require('../core/money');

/**
 * Pets & Companions catalog. Pets are service-owned companions, not inventory
 * items and not Central Marketplace products. Adoption is a one-time purchase;
 * feeding costs K-Cash and raises the pet's level toward the hard 25-level
 * ceiling. Costs are integer minor units (100 minor = 1 K-Cash).
 */
const PETS = Object.freeze({
  puppy: Object.freeze({
    id: 'puppy',
    name: 'Puppy',
    description: 'A loyal starter companion with low adoption and feed costs.',
    baseCostMinor: 5_000_000,
    feedCostMinor: 100_000,
    feedXp: 50,
    maxLevel: 25,
  }),
  kitten: Object.freeze({
    id: 'kitten',
    name: 'Kitten',
    description: 'A quick companion that learns faster than a puppy.',
    baseCostMinor: 8_000_000,
    feedCostMinor: 150_000,
    feedXp: 80,
    maxLevel: 25,
  }),
  parrot: Object.freeze({
    id: 'parrot',
    name: 'Parrot',
    description: 'A talkative companion with mid-game feed costs.',
    baseCostMinor: 12_000_000,
    feedCostMinor: 250_000,
    feedXp: 120,
    maxLevel: 25,
  }),
  dragon: Object.freeze({
    id: 'dragon',
    name: 'Dragon',
    description: 'A rare companion whose feed cost and XP demand are much higher.',
    baseCostMinor: 25_000_000,
    feedCostMinor: 500_000,
    feedXp: 250,
    maxLevel: 25,
  }),
  phoenix: Object.freeze({
    id: 'phoenix',
    name: 'Phoenix',
    description: 'The end-game companion: expensive to adopt and expensive to feed.',
    baseCostMinor: 50_000_000,
    feedCostMinor: 1_000_000,
    feedXp: 500,
    maxLevel: 25,
  }),
});

const XP_PER_LEVEL_BASE = 1000;
const XP_PER_LEVEL_MULTIPLIER = 2;

function getPet(petId) {
  if (typeof petId !== 'string') return null;
  return PETS[petId.trim().toLowerCase()] || null;
}

function xpToNext(level) {
  if (!Number.isInteger(level) || level < 1) throw new Error('level must be a positive integer');
  return XP_PER_LEVEL_BASE * XP_PER_LEVEL_MULTIPLIER * level;
}

function listPets() {
  return Object.values(PETS).map((entry) => ({
    id: entry.id,
    name: entry.name,
    description: entry.description,
    maxLevel: entry.maxLevel,
    adoptionCostMinor: entry.baseCostMinor,
    adoptionCost: formatMinor(entry.baseCostMinor),
    feedCostMinor: entry.feedCostMinor,
    feedCost: formatMinor(entry.feedCostMinor),
    feedXp: entry.feedXp,
  }));
}

module.exports = {
  PETS,
  PET_IDS: Object.keys(PETS),
  MAX_LEVEL: 25,
  getPet,
  xpToNext,
  listPets,
};