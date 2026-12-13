'use strict';
const economy = require('./economy');
const items = require('./items');

/**
 * Pets: adopt, feed, train, battle wilds. Pets are stored on the user doc
 * (user.pets[]) so a pet is part of the same shared state as the wallet.
 * Stats are derived from species + level — never stored stale.
 */
const SPECIES = {
  rabbit: { label: 'Rabbit', emoji: '🐰', tier: 'Common', price: 80, hp: 45, atk: 6, def: 3 },
  cat: { label: 'Cat', emoji: '🐱', tier: 'Common', price: 150, hp: 55, atk: 9, def: 4 },
  dog: { label: 'Dog', emoji: '🐶', tier: 'Common', price: 150, hp: 65, atk: 10, def: 5 },
  owl: { label: 'Owl', emoji: '🦉', tier: 'Rare', price: 400, hp: 60, atk: 14, def: 6 },
  fox: { label: 'Fox', emoji: '🦊', tier: 'Rare', price: 600, hp: 65, atk: 15, def: 7 },
  wolf: { label: 'Wolf', emoji: '🐺', tier: 'Epic', price: 1200, hp: 85, atk: 19, def: 9 },
  panda: { label: 'Panda', emoji: '🐼', tier: 'Epic', price: 1500, hp: 110, atk: 16, def: 13 },
  dragon: { label: 'Dragon', emoji: '🐉', tier: 'Legendary', price: 6000, hp: 130, atk: 28, def: 14 },
  phoenix: { label: 'Phoenix', emoji: '🦅', tier: 'Legendary', price: 8000, hp: 120, atk: 30, def: 12 },
};
const MAX_PETS = 6;
const PET_FOOD_PRICE = 50;

function petStats(pet) {
  const sp = SPECIES[pet.species] || SPECIES.cat;
  const lvl = pet.level || 1;
  return {
    maxHp: sp.hp + (lvl - 1) * 10,
    atk: sp.atk + (lvl - 1) * 2,
    def: sp.def + (lvl - 1),
  };
}

function addPetXp(pet, amount) {
  const before = pet.level || 1;
  pet.xp = (pet.xp || 0) + Math.max(0, Math.floor(amount || 0));
  pet.level = economy.levelFromXp(pet.xp);
  return { gained: pet.level - before, level: pet.level };
}

function activePet(user) {
  if (!user.pets || !user.pets.length) return null;
  if (user.activePet < 0 || user.activePet >= user.pets.length) user.activePet = 0;
  return user.pets[user.activePet];
}

function requirePet(user) {
  const pet = activePet(user);
  if (!pet) throw new Error("You have no pet yet — adopt one with !adopt <species> (see !pets).");
  return pet;
}

function adopt(user, speciesKey, name, opts = {}) {
  const key = String(speciesKey || '').trim().toLowerCase();
  const sp = SPECIES[key];
  if (!sp) {
    throw new Error(`Unknown species "${speciesKey}". Available: ${Object.keys(SPECIES).join(', ')}.`);
  }
  if (!user.pets) user.pets = [];
  if (user.pets.length >= MAX_PETS) throw new Error(`Your kennel is full (${MAX_PETS} pets max).`);
  economy.spendMoney(user, sp.price, `adopting a ${sp.label}`);
  const pet = {
    species: key,
    name: (name || sp.label).toString().slice(0, 24),
    level: 1,
    xp: 0,
    hunger: 80,
    bond: 0,
    battles: 0,
    wins: 0,
  };
  user.pets.push(pet);
  if (user.activePet < 0) user.activePet = user.pets.length - 1;
  return pet;
}

function setActive(user, index1) {
  const i = Math.floor(Number(index1)) - 1;
  if (!user.pets || i < 0 || i >= user.pets.length) {
    throw new Error(`No pet #${index1} — you have ${user.pets ? user.pets.length : 0}. See !pets.`);
  }
  user.activePet = i;
  return user.pets[i];
}

/** Feed the active pet one pet_food from inventory (the command auto-buys if needed). */
function feed(user) {
  const pet = requirePet(user);
  if (pet.hunger >= 100) throw new Error(`${pet.name} is already full!`);
  items.removeItem(user, 'pet_food', 1);
  pet.hunger = Math.min(100, pet.hunger + 35);
  pet.bond = (pet.bond || 0) + 2;
  return pet;
}

function train(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const pet = requirePet(user);
  if (pet.hunger < 15) throw new Error(`${pet.name} is too hungry to train — feed it first (!feed).`);
  economy.spendEnergy(user, 10, opts);
  const xpGain = 18 + Math.floor(rng() * 18);
  const res = addPetXp(pet, xpGain);
  pet.hunger = Math.max(0, pet.hunger - 12);
  pet.bond = (pet.bond || 0) + 1;
  return { pet, xpGain, ...res };
}

function battleWild(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const pet = requirePet(user);
  if (pet.hunger < 10) throw new Error(`${pet.name} is too hungry to battle — feed it first (!feed).`);
  economy.spendEnergy(user, 12, opts);

  const keys = Object.keys(SPECIES);
  const wildSpecies = keys[Math.floor(rng() * keys.length) % keys.length];
  const wildLevel = Math.max(1, pet.level + (Math.floor(rng() * 4) - 1));
  const wild = { species: wildSpecies, level: wildLevel };
  const ws = petStats(wild);
  const ps = petStats(pet);

  let petHp = ps.maxHp;
  let wildHp = ws.maxHp;
  let rounds = 0;
  while (petHp > 0 && wildHp > 0 && rounds < 25) {
    rounds += 1;
    wildHp -= Math.max(1, ps.atk + Math.floor(rng() * 5) - ws.def);
    if (wildHp <= 0) break;
    petHp -= Math.max(1, ws.atk + Math.floor(rng() * 5) - ps.def);
  }
  const win = wildHp <= 0;
  pet.battles = (pet.battles || 0) + 1;
  pet.hunger = Math.max(0, pet.hunger - rounds * 2);
  let xpGain = 0;
  let loot = null;
  if (win) {
    pet.wins = (pet.wins || 0) + 1;
    xpGain = 25 + wildLevel * 8;
    addPetXp(pet, xpGain);
    pet.bond = (pet.bond || 0) + 2;
    economy.addXP(user, 15);
    if (rng() < 0.35) { items.addItem(user, 'pet_food', 1); loot = 'pet_food'; }
  } else {
    xpGain = 8;
    addPetXp(pet, xpGain);
  }
  user.stats.petBattles = (user.stats.petBattles || 0) + 1;
  return { pet, wildSpecies, wildLevel, win, rounds, xpGain, loot, petHpLeft: Math.max(0, petHp) };
}

module.exports = {
  SPECIES, MAX_PETS, PET_FOOD_PRICE,
  petStats, addPetXp, activePet, adopt, setActive, feed, train, battleWild,
};
