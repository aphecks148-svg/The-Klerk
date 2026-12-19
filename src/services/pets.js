'use strict';
const economy = require('./economy');
const items = require('./items');

/**
 * Advanced pet life. A pet is much more than a stat block now:
 *  - needs: hunger, thirst, mood, pet energy (regen 1/min), bond — actions
 *    spend them; hitting 0 hunger/thirst makes the pet SICK until healed.
 *  - growth: xp/levels, evolutions, rebirth (prestige), fusion (consume a
 *    pet for permanent bonuses), breeding (inherit a parent's species/trait).
 *  - social: gift/trade with other players, PvP arena, contests/shows,
 *    rescues, a species dex that tracks everything you've ever owned.
 *  - economy: pet shop (food/water/toys/medicine/costumes), hotel stays,
 *    vet bills, release fees — pets are a real money sink.
 * Stats are derived (species + level + fusion/rebirth bonuses), never
 * stored stale. Every field is lazily defaulted by ensurePet(), so pets
 * saved by older versions keep working.
 */
const SPECIES = {
  /* ---------- Common ---------- */
  rabbit: { label: 'Rabbit', emoji: '🐰', tier: 'Common', price: 2000, hp: 45, atk: 6, def: 3 },
  cat: { label: 'Cat', emoji: '🐱', tier: 'Common', price: 3000, hp: 55, atk: 9, def: 4 },
  dog: { label: 'Dog', emoji: '🐶', tier: 'Common', price: 3500, hp: 65, atk: 10, def: 5 },
  hamster: { label: 'Hamster', emoji: '🐹', tier: 'Common', price: 2500, hp: 40, atk: 5, def: 2 },
  goldfish: { label: 'Goldfish', emoji: '🐟', tier: 'Common', price: 1800, hp: 35, atk: 4, def: 1 },

  /* ---------- Uncommon ---------- */
  owl: { label: 'Owl', emoji: '🦉', tier: 'Uncommon', price: 8000, hp: 70, atk: 14, def: 6 },
  fox: { label: 'Fox', emoji: '🦊', tier: 'Uncommon', price: 10000, hp: 75, atk: 15, def: 7 },
  parrot: { label: 'Parrot', emoji: '🦜', tier: 'Uncommon', price: 9000, hp: 60, atk: 13, def: 5 },
  deer: { label: 'Deer', emoji: '🦌', tier: 'Uncommon', price: 12000, hp: 85, atk: 12, def: 8 },
  raccoon: { label: 'Raccoon', emoji: '🦝', tier: 'Uncommon', price: 9500, hp: 70, atk: 11, def: 7 },

  /* ---------- Rare ---------- */
  wolf: { label: 'Wolf', emoji: '🐺', tier: 'Rare', price: 25000, hp: 95, atk: 19, def: 9 },
  panda: { label: 'Panda', emoji: '🐼', tier: 'Rare', price: 30000, hp: 110, atk: 16, def: 13 },
  tiger: { label: 'Tiger', emoji: '🐯', tier: 'Rare', price: 35000, hp: 105, atk: 21, def: 10 },
  leopard: { label: 'Leopard', emoji: '🐆', tier: 'Rare', price: 40000, hp: 95, atk: 22, def: 11 },
  red_panda: { label: 'Red Panda', emoji: '🦥', tier: 'Rare', price: 45000, hp: 90, atk: 14, def: 12 },

  /* ---------- Epic ---------- */
  dragon: { label: 'Dragon', emoji: '🐉', tier: 'Epic', price: 80000, hp: 130, atk: 28, def: 14 },
  phoenix: { label: 'Phoenix', emoji: '🦅', tier: 'Epic', price: 100000, hp: 120, atk: 30, def: 12 },
  griffin: { label: 'Griffin', emoji: '🦁', tier: 'Epic', price: 120000, hp: 140, atk: 26, def: 15 },
  kraken: { label: 'Kraken', emoji: '🐙', tier: 'Epic', price: 140000, hp: 150, atk: 24, def: 17 },
  cerberus: { label: 'Cerberus', emoji: '🐕‍🦺', tier: 'Epic', price: 150000, hp: 160, atk: 27, def: 16 },

  /* ---------- Legendary ---------- */
  hydra: { label: 'Hydra', emoji: '🐉', tier: 'Legendary', price: 200000, hp: 180, atk: 34, def: 18 },
  basilisk: { label: 'Basilisk', emoji: '🐍', tier: 'Legendary', price: 220000, hp: 150, atk: 36, def: 14 },
  chimera: { label: 'Chimera', emoji: '🐐', tier: 'Legendary', price: 260000, hp: 170, atk: 32, def: 19 },
  roc: { label: 'Roc', emoji: '🦅', tier: 'Legendary', price: 300000, hp: 160, atk: 38, def: 15 },
  behemoth: { label: 'Behemoth', emoji: '🐘', tier: 'Legendary', price: 350000, hp: 200, atk: 30, def: 22 },

  /* ---------- Mythic ---------- */
  primal_dragon: { label: 'Primal Dragon', emoji: '🐲', tier: 'Mythic', price: 450000, hp: 220, atk: 42, def: 24 },
  world_turtle: { label: 'World Turtle', emoji: '🐢', tier: 'Mythic', price: 500000, hp: 260, atk: 28, def: 30 },
  void_serpent: { label: 'Void Serpent', emoji: '🐍', tier: 'Mythic', price: 550000, hp: 200, atk: 45, def: 22 },

  /* ---------- Divine ---------- */
  celestial_phoenix: { label: 'Celestial Phoenix', emoji: '🔥', tier: 'Divine', price: 750000, hp: 250, atk: 50, def: 28 },
  primordial_dragon: { label: 'Primordial Dragon', emoji: '🌌', tier: 'Divine', price: 1000000, hp: 300, atk: 60, def: 35 },

  // Evolution-only (price 0 = not directly adoptable)
  hare: { label: 'Hare', emoji: '🐇', tier: 'Rare', price: 0, hp: 70, atk: 12, def: 6 },
  lynx: { label: 'Lynx', emoji: '🐈‍⬛', tier: 'Epic', price: 0, hp: 90, atk: 20, def: 10 },
  snowowl: { label: 'Snow Owl', emoji: '🦉', tier: 'Epic', price: 0, hp: 95, atk: 22, def: 10 },
  kitsune: { label: 'Kitsune', emoji: '🦊', tier: 'Legendary', price: 0, hp: 100, atk: 26, def: 12 },
  direwolf: { label: 'Dire Wolf', emoji: '🐺', tier: 'Legendary', price: 0, hp: 140, atk: 30, def: 14 },
  elderdragon: { label: 'Elder Dragon', emoji: '🐲', tier: 'Mythic', price: 0, hp: 180, atk: 40, def: 20 },
};
const EVOLUTIONS = {
  rabbit: { to: 'hare', level: 8, cost: 800 },
  cat: { to: 'lynx', level: 10, cost: 2000 },
  owl: { to: 'snowowl', level: 10, cost: 2500 },
  fox: { to: 'kitsune', level: 12, cost: 4000 },
  wolf: { to: 'direwolf', level: 15, cost: 6000 },
  dragon: { to: 'elderdragon', level: 20, cost: 15000 },
};
const MAX_PETS = 6;
const PET_FOOD_PRICE = 500;
const WATER_PRICE = 100;
const HOTEL_PRICE = 3000;
const VET_PRICE = 1200;
const RENAME_PRICE = 1000;
const BREED_FEE = 10000;
const RELEASE_BASE = 250;

const TRAITS = ['Brave', 'Gentle', 'Curious', 'Playful', 'Sleepy', 'Loyal'];
const TRICKS = [
  'spins in a circle', 'rolls over', 'gives you a high five', 'fetches the stick',
  'plays dead', 'dances', 'stands guard', 'sits prettily', 'chases its tail', 'does a backflip',
];

/* ---------------- Pet Skills ---------------- */
const PET_SKILLS = {
  tackle:    { name: 'Tackle',    emoji: '💥', power: 12, type: 'attack',  desc: 'A basic physical attack' },
  ember:     { name: 'Ember',     emoji: '🔥', power: 15, type: 'attack',  desc: 'A fiery attack' },
  watergun:  { name: 'Water Gun', emoji: '💧', power: 15, type: 'attack',  desc: 'High-pressure water blast' },
  quick:     { name: 'Quick',     emoji: '⚡', power: 10, type: 'attack',  desc: 'Strikes first, lower power' },
  heal:      { name: 'Heal',      emoji: '💚', power: 25, type: 'heal',    desc: 'Restore HP' },
  growl:     { name: 'Growl',     emoji: '🐺', power: 0,  type: 'buff',    desc: 'Lower opponent attack' },
};

const SKILL_BOOK_MAP = {
  skill_book: null, // random skill
  evolution_stone_fire: 'ember',
  evolution_stone_water: 'watergun',
  evolution_stone_thunder: 'quick',
};

function petPower(pet) {
  const st = petStats(pet);
  return st.atk + st.def + (pet.level || 1) * 2 + Math.floor((pet.bond || 0) * 0.5) + (pet.bonusAtk || 0) + Math.floor((pet.bonusHp || 0) / 10);
}

function learnSkill(pet, skillKey) {
  const skill = PET_SKILLS[skillKey];
  if (!skill) throw new Error(`Unknown skill "${skillKey}". Skills: ${Object.keys(PET_SKILLS).join(', ')}.`);
  if (!pet.skills) pet.skills = [];
  if (pet.skills.includes(skillKey)) throw new Error(`${pet.name} already knows ${skill.name}!`);
  pet.skills.push(skillKey);
  return { pet, skill };
}

function forgetSkill(pet, skillKey) {
  if (!pet.skills || !pet.skills.includes(skillKey)) throw new Error(`${pet.name} doesn't know that skill.`);
  pet.skills = pet.skills.filter((s) => s !== skillKey);
  return pet;
}

function useSkill(pet, skillKey, targetPet, rng = Math.random) {
  const skill = PET_SKILLS[skillKey];
  if (!skill) throw new Error(`Unknown skill "${skillKey}".`);
  if (!pet.skills || !pet.skills.includes(skillKey)) throw new Error(`${pet.name} doesn't know ${skill.name}!`);

  const st = petStats(pet);
  const tst = petStats(targetPet);
  const result = { skill, usedBy: pet.name, usedAgainst: targetPet.name, damage: 0, heal: 0, message: '' };

  if (skill.type === 'attack') {
    // Damage = power + atk bonus - def, with random variance
    const baseDmg = Math.max(1, skill.power + Math.floor(st.atk * 0.5) - Math.floor(tst.def * 0.3));
    const variance = Math.floor(rng() * 6) - 3; // -3 to +2
    result.damage = Math.max(1, baseDmg + variance);
    targetPet.hunger = Math.max(0, (targetPet.hunger || 0) - 5);
    targetPet.thirst = Math.max(0, (targetPet.thirst || 0) - 5);
    result.message = `${pet.name} used ${skill.emoji} ${skill.name}! -${result.damage} HP to ${targetPet.name}`;
  } else if (skill.type === 'heal') {
    const healAmt = skill.power + Math.floor(st.atk * 0.3);
    pet.hunger = Math.min(100, (pet.hunger || 0) + 10);
    pet.mood = Math.min(100, (pet.mood || 0) + 5);
    result.heal = healAmt;
    result.message = `${pet.name} used ${skill.emoji} ${skill.name}! +${healAmt} HP restored`;
  } else if (skill.type === 'buff') {
    result.message = `${pet.name} used ${skill.emoji} ${skill.name}! ${targetPet.name}'s attack is lowered`;
  }
  return result;
}
const PET_ITEMS = {
  pet_food: { label: 'Pet Food', emoji: '🍖', price: 500 },
  premium_food: { label: 'Premium Pet Food', emoji: '🍗', price: 2000 },
  water: { label: 'Water Bottle', emoji: '💧', price: 100 },
  ball: { label: 'Toy Ball', emoji: '🎾', price: 1500 },
  bone: { label: 'Toy Bone', emoji: '🦴', price: 2000 },
  medicine: { label: 'Pet Medicine', emoji: '💊', price: 1200 },
  evolution_stone_fire: { label: 'Fire Stone', emoji: '🔥', price: 5000 },
  evolution_stone_water: { label: 'Water Stone', emoji: '💧', price: 5000 },
  evolution_stone_thunder: { label: 'Thunder Stone', emoji: '⚡', price: 5000 },
  evolution_stone_leaf: { label: 'Leaf Stone', emoji: '🌿', price: 5000 },
  skill_book: { label: 'Skill Book', emoji: '📖', price: 10000 },
  hat: { label: 'Tiny Hat', emoji: '🎩', price: 3000, costume: true },
  bowtie: { label: 'Bowtie', emoji: '🎀', price: 2500, costume: true },
  hoodie: { label: 'Hoodie', emoji: '🧥', price: 4000, costume: true },
  crown: { label: 'Royal Crown', emoji: '👑', price: 20000, costume: true },
};
const RESCUE_POOL = ['rabbit', 'cat', 'dog', 'cat', 'dog', 'owl'];
const PET_QUEST_POOL = [
  { id: 'feed2', label: 'Feed your pet 2 times', metric: 'feed', target: 2, rewardMoney: 1500 },
  { id: 'play3', label: 'Play with your pet 3 times', metric: 'play', target: 3, rewardMoney: 2000 },
  { id: 'train2', label: 'Train your pet 2 times', metric: 'train', target: 2, rewardMoney: 2500 },
  { id: 'walk2', label: 'Walk your pet 2 times', metric: 'walk', target: 2, rewardMoney: 2000 },
  { id: 'hunt1', label: 'Hunt together 1 time (!pethunt)', metric: 'hunt', target: 1, rewardMoney: 3000 },
  { id: 'win1', label: 'Win 1 pet battle', metric: 'win', target: 1, rewardMoney: 3500 },
];

function nowOf(opts = {}) { return opts.now != null ? opts.now : Date.now(); }
function rngOf(opts = {}) { return opts.rng || Math.random; }
function clamp(v) { return Math.max(0, Math.min(100, Math.round(v))); }

/* ---------------- pet construction / lazy defaults ---------------- */
function makePet(species, name, opts = {}, extra = {}) {
  const rng = rngOf(opts);
  const sp = SPECIES[species] || SPECIES.cat;
  return {
    species,
    name: (name || sp.label).toString().slice(0, 24),
    level: 1, xp: 0,
    hunger: 80, thirst: 100, mood: 70, energy: 100,
    energyUpdatedAt: nowOf(opts),
    bond: 0, battles: 0, wins: 0,
    trait: TRAITS[Math.floor(rng() * TRAITS.length) % TRAITS.length],
    tricks: [], costume: null,
    bonusAtk: 0, bonusHp: 0, rebirths: 0, fusions: 0,
    sick: false, shiny: false,
    dead: false, diedAt: null, hungerZeroAt: null,
    contestDates: {}, lastBredAt: 0, quest: null,
    ...extra,
  };
}

/** Fill every field old saves are missing + regen pet energy (1/min). Pets starve to death if left at 0 hunger for 60+ minutes. */
function ensurePet(pet, now = Date.now()) {
  if (!pet) return pet;
  const d = makePet(pet.species || 'cat', pet.name, { now });
  for (const k of Object.keys(d)) {
    if (pet[k] === undefined) pet[k] = d[k];
  }
  if (!Array.isArray(pet.tricks)) pet.tricks = [];
  if (!pet.contestDates || typeof pet.contestDates !== 'object') pet.contestDates = {};
  const elapsedMin = Math.max(0, (now - (pet.energyUpdatedAt || now)) / 60000);
  if (elapsedMin > 0) {
    pet.energy = clamp((pet.energy || 0) + elapsedMin * 1);
    pet.energyUpdatedAt = now;
  }
  // Starvation death: if hunger has been 0 for 60+ minutes, the pet dies.
  if (!pet.dead && (pet.hunger || 0) <= 0) {
    if (!pet.hungerZeroAt) pet.hungerZeroAt = now;
    else if (now - pet.hungerZeroAt >= 60 * 60000) {
      pet.dead = true;
      pet.diedAt = now;
      pet.sick = false;
      pet.hunger = 0;
      pet.thirst = 0;
      pet.mood = 0;
      pet.energy = 0;
    }
  } else if ((pet.hunger || 0) > 0) {
    pet.hungerZeroAt = null;
  }
  return pet;
}

function ensureDex(user) {
  if (!Array.isArray(user.petDex)) user.petDex = [];
  return user.petDex;
}
function recordDex(user, species) {
  const dex = ensureDex(user);
  if (species && SPECIES[species] && !dex.includes(species)) dex.push(species);
  return dex;
}

function petStats(pet) {
  const sp = SPECIES[pet.species] || SPECIES.cat;
  const lvl = pet.level || 1;
  return {
    maxHp: sp.hp + (lvl - 1) * 10 + (pet.bonusHp || 0),
    atk: sp.atk + (lvl - 1) * 2 + (pet.bonusAtk || 0),
    def: sp.def + (lvl - 1),
  };
}

function addPetXp(pet, amount) {
  const before = pet.level || 1;
  pet.xp = (pet.xp || 0) + Math.max(0, Math.floor(amount || 0));
  pet.level = economy.levelFromXp(pet.xp);
  return { gained: pet.level - before, level: pet.level };
}

function applyDelta(pet, { hunger = 0, thirst = 0, mood = 0, energy = 0 } = {}) {
  if (hunger) pet.hunger = clamp((pet.hunger || 0) + hunger);
  if (thirst) pet.thirst = clamp((pet.thirst || 0) + thirst);
  if (mood) pet.mood = clamp((pet.mood || 0) + mood);
  if (energy) pet.energy = clamp((pet.energy || 0) + energy);
  if ((pet.hunger || 0) <= 0 || (pet.thirst || 0) <= 0) pet.sick = true;
  return pet;
}

function spendPetEnergy(pet, amount, opts = {}) {
  ensurePet(pet, nowOf(opts));
  const n = economy.assertPositiveInt(amount, 'Pet energy cost');
  if ((pet.energy || 0) < n) {
    throw new Error(`${pet.name} is exhausted (pet energy ${Math.floor(pet.energy || 0)}/100) — let it rest, feed it, or !pethotel.`);
  }
  pet.energy -= n;
  return pet.energy;
}

function assertNotSick(pet) {
  if (pet.sick) throw new Error(`${pet.name} is sick! Heal it first with !petheal (medicine or the vet).`);
}

function activePet(user) {
  if (!user.pets || !user.pets.length) return null;
  if (user.activePet < 0 || user.activePet >= user.pets.length) user.activePet = 0;
  return ensurePet(user.pets[user.activePet]);
}

function requirePet(user) {
  const pet = activePet(user);
  if (!pet) throw new Error("You have no pet yet — adopt one with !adopt <species> (see !pets).");
  if (pet.dead) throw new Error(`${pet.name} is dead (⚰️). Revive with !petrevive or remove with !petdelete.`);
  return pet;
}

/* ---------------- generic auto-battle ---------------- */
function simulate(att, def, rng) {
  let aHp = att.maxHp;
  let dHp = def.maxHp;
  let rounds = 0;
  while (aHp > 0 && dHp > 0 && rounds < 25) {
    rounds += 1;
    dHp -= Math.max(1, att.atk + Math.floor(rng() * 5) - def.def);
    if (dHp <= 0) break;
    aHp -= Math.max(1, def.atk + Math.floor(rng() * 5) - att.def);
  }
  return { win: dHp <= 0, rounds, hpLeft: Math.max(0, aHp) };
}

/* ---------------- adopt / basics ---------------- */
function adopt(user, speciesKey, name, opts = {}) {
  const key = String(speciesKey || '').trim().toLowerCase();
  const sp = SPECIES[key];
  if (!sp) {
    throw new Error(`Unknown species "${speciesKey}". Available: ${Object.keys(SPECIES).filter((k) => SPECIES[k].price > 0).join(', ')}.`);
  }
  if (!sp.price) {
    throw new Error(`${sp.label}s can't be adopted directly — evolve a pet into one with !petevolve.`);
  }
  if (!user.pets) user.pets = [];
  if (user.pets.length >= MAX_PETS) throw new Error(`Your kennel is full (${MAX_PETS} pets max).`);
  economy.spendMoney(user, sp.price, `adopting a ${sp.label}`);
  const pet = makePet(key, name, opts);
  user.pets.push(pet);
  if (user.activePet < 0) user.activePet = user.pets.length - 1;
  recordDex(user, key);
  user.stats.petsCaught = (user.stats.petsCaught || 0) + 1;
  return pet;
}

function setActive(user, index1) {
  const i = Math.floor(Number(index1)) - 1;
  if (!user.pets || i < 0 || i >= user.pets.length) {
    throw new Error(`No pet #${index1} — you have ${user.pets ? user.pets.length : 0}. See !pets.`);
  }
  user.activePet = i;
  return ensurePet(user.pets[i]);
}

function rename(user, newName, index1) {
  let pet;
  if (index1 != null) {
    const i = Math.floor(Number(index1)) - 1;
    if (!user.pets || i < 0 || i >= user.pets.length) {
      throw new Error(`No pet #${index1} — you have ${user.pets ? user.pets.length : 0}. See !pets.`);
    }
    pet = ensurePet(user.pets[i]);
  } else {
    pet = requirePet(user);
  }
  const name = String(newName || '').trim().slice(0, 24);
  if (name.length < 2) throw new Error('Give your pet a name of at least 2 characters.');
  if (name.toLowerCase() === pet.name.toLowerCase()) throw new Error(`${pet.name} is already called that.`);
  economy.spendMoney(user, RENAME_PRICE, 'the rename tag');
  pet.name = name;
  return pet;
}

function feed(user) {
  const pet = requirePet(user);
  if (pet.hunger >= 100) throw new Error(`${pet.name} is already full!`);
  items.removeItem(user, 'pet_food', 1);
  applyDelta(pet, { hunger: 35, thirst: -5, mood: 3 });
  pet.bond = (pet.bond || 0) + 2;
  if (pet.hunger > 0 && pet.thirst > 0 && pet.sick && pet.hunger >= 40) pet.sick = false;
  bumpPetQuest(user, 'feed');
  return pet;
}

/** Drink one water item (the command auto-buys if you have none). */
function giveWater(user) {
  const pet = requirePet(user);
  if (pet.thirst >= 100) throw new Error(`${pet.name} is fully hydrated.`);
  items.removeItem(user, 'water', 1);
  applyDelta(pet, { thirst: 45, mood: 2 });
  if (pet.sick && pet.thirst > 0 && pet.hunger > 0) pet.sick = false;
  return pet;
}

function play(user, opts = {}) {
  const pet = requirePet(user);
  assertNotSick(pet);
  economy.spendEnergy(user, 5, opts);
  spendPetEnergy(pet, 5, opts);
  applyDelta(pet, { hunger: -5, thirst: -10, mood: 15 });
  pet.bond = (pet.bond || 0) + 3;
  bumpPetQuest(user, 'play');
  return pet;
}

function train(user, opts = {}) {
  const rng = rngOf(opts);
  const pet = requirePet(user);
  assertNotSick(pet);
  if (pet.hunger < 15) throw new Error(`${pet.name} is too hungry to train — feed it first (!feed).`);
  if (pet.thirst < 15) throw new Error(`${pet.name} is too thirsty to train — give it water (!water).`);
  economy.spendEnergy(user, 10, opts);
  spendPetEnergy(pet, 10, opts);
  const xpGain = 18 + Math.floor(rng() * 18);
  const res = addPetXp(pet, xpGain);
  applyDelta(pet, { hunger: -12, thirst: -12, mood: 3 });
  pet.bond = (pet.bond || 0) + 1;
  bumpPetQuest(user, 'train');
  return { pet, xpGain, ...res };
}

function battleWild(user, opts = {}) {
  const rng = rngOf(opts);
  const pet = requirePet(user);
  assertNotSick(pet);
  if (pet.hunger < 10) throw new Error(`${pet.name} is too hungry to battle — feed it first (!feed).`);
  if (pet.thirst < 10) throw new Error(`${pet.name} is too thirsty to battle — give it water (!water).`);
  economy.spendEnergy(user, 12, opts);
  spendPetEnergy(pet, 15, opts);

  const keys = Object.keys(SPECIES).filter((k) => SPECIES[k].price > 0);
  const wildSpecies = keys[Math.floor(rng() * keys.length) % keys.length];
  const wildLevel = Math.max(1, pet.level + (Math.floor(rng() * 4) - 1));
  const ps = petStats(pet);
  const ws = petStats({ species: wildSpecies, level: wildLevel });
  const { win, rounds, hpLeft } = simulate(ps, ws, rng);

  pet.battles = (pet.battles || 0) + 1;
  applyDelta(pet, { hunger: -rounds * 2, thirst: -12, mood: win ? 10 : -8 });
  let xpGain = 0;
  let loot = null;
  if (win) {
    pet.wins = (pet.wins || 0) + 1;
    xpGain = 25 + wildLevel * 8;
    addPetXp(pet, xpGain);
    pet.bond = (pet.bond || 0) + 2;
    economy.addXP(user, 15);
    if (rng() < 0.35) { items.addItem(user, 'pet_food', 1); loot = 'pet_food'; }
    bumpPetQuest(user, 'win');
  } else {
    xpGain = 8;
    addPetXp(pet, xpGain);
  }
  user.stats.petBattles = (user.stats.petBattles || 0) + 1;
  return { pet, wildSpecies, wildLevel, win, rounds, xpGain, loot, petHpLeft: hpLeft };
}

function walk(user, opts = {}) {
  const rng = rngOf(opts);
  const pet = requirePet(user);
  assertNotSick(pet);
  economy.spendEnergy(user, 8, opts);
  spendPetEnergy(pet, 10, opts);
  applyDelta(pet, { hunger: -10, thirst: -15, mood: 18 });
  pet.bond = (pet.bond || 0) + 2;
  let find = null;
  if (rng() < 0.35) {
    if (rng() < 0.5) {
      const found = ['berry', 'herb', 'honey'][Math.floor(rng() * 3) % 3];
      items.addItem(user, found, 1);
      find = { type: 'item', item: found, name: items.nameOf(found) };
    } else {
      const money = economy.randInt(rng, 30, 120);
      economy.addMoney(user, money);
      find = { type: 'money', money };
    }
  }
  bumpPetQuest(user, 'walk');
  return { pet, find };
}

function trick(user, opts = {}) {
  const rng = rngOf(opts);
  const pet = requirePet(user);
  assertNotSick(pet);
  if (!pet.tricks.length) {
    economy.spendEnergy(user, 5, opts);
    spendPetEnergy(pet, 5, opts);
    const learned = TRICKS[Math.floor(rng() * TRICKS.length) % TRICKS.length];
    pet.tricks.push(learned);
    applyDelta(pet, { mood: 5 });
    return { pet, learned, performed: null };
  }
  spendPetEnergy(pet, 3, opts);
  const performed = pet.tricks[Math.floor(rng() * pet.tricks.length) % pet.tricks.length];
  applyDelta(pet, { mood: 8 });
  pet.bond = (pet.bond || 0) + 1;
  return { pet, learned: null, performed };
}

function toy(user, toyKey, opts = {}) {
  const pet = requirePet(user);
  assertNotSick(pet);
  let key = toyKey ? String(toyKey).toLowerCase() : null;
  if (key && !['ball', 'bone'].includes(key)) throw new Error(`Toys are: ball, bone. See !petshop.`);
  if (!key) key = items.countItem(user, 'ball') ? 'ball' : (items.countItem(user, 'bone') ? 'bone' : null);
  if (!key) throw new Error('No toy in your pet supplies — buy one with !petbuy ball (see !petshop).');
  items.removeItem(user, key, 1);
  spendPetEnergy(pet, 5, opts);
  applyDelta(pet, { hunger: -5, thirst: -8, mood: 25 });
  pet.bond = (pet.bond || 0) + 5;
  return { pet, toy: key };
}

/* ---------------- health / care ---------------- */
function heal(user) {
  const pet = requirePet(user);
  const needsHeal = pet.sick || pet.hunger < 40 || pet.thirst < 40 || pet.mood < 35;
  if (!needsHeal) throw new Error(`${pet.name} is healthy — hunger ${pet.hunger}, thirst ${pet.thirst}, mood ${pet.mood}. No vet bill needed!`);
  let usedMedicine = false;
  let paid = 0;
  if (items.countItem(user, 'medicine') >= 1) {
    items.removeItem(user, 'medicine', 1);
    usedMedicine = true;
  } else {
    economy.spendMoney(user, VET_PRICE, 'the vet bill');
    paid = VET_PRICE;
  }
  pet.sick = false;
  pet.hunger = Math.max(pet.hunger || 0, 60);
  pet.thirst = Math.max(pet.thirst || 0, 60);
  pet.mood = Math.max(pet.mood || 0, 75);
  pet.energy = clamp((pet.energy || 0) + 20);
  pet.energyUpdatedAt = Date.now();
  return { pet, usedMedicine, paid };
}

function hotel(user) {
  const pet = requirePet(user);
  economy.spendMoney(user, HOTEL_PRICE, 'the pet hotel');
  pet.hunger = 100; pet.thirst = 100; pet.mood = 90; pet.energy = 100;
  pet.sick = false;
  pet.energyUpdatedAt = Date.now();
  pet.bond = (pet.bond || 0) + 1;
  return { pet, paid: HOTEL_PRICE };
}

function careStatus(user, opts = {}) {
  const pet = requirePet(user);
  ensurePet(pet, nowOf(opts));
  const needs = [];
  if (pet.sick) needs.push('sick — heal with !petheal');
  if (pet.hunger < 30) needs.push('hungry — !feed');
  if (pet.thirst < 30) needs.push('thirsty — !water');
  if (pet.energy < 25) needs.push('exhausted — let it rest (energy regens 1/min)');
  if (pet.mood < 35) needs.push('bored — !play or !petwalk');
  const cur = (pet.xp || 0) - economy.xpThreshold(pet.level || 1);
  const next = Math.max(1, economy.xpThreshold((pet.level || 1) + 1) - economy.xpThreshold(pet.level || 1));
  return {
    pet, needs,
    xpInto: cur, xpNext: next,
    sick: !!pet.sick,
  };
}

/* ---------------- shop / inventory ---------------- */
function buyPetItem(user, itemKey, qty = 1) {
  const key = String(itemKey || '').trim().toLowerCase().replace(/\s+/g, '_');
  const def = PET_ITEMS[key];
  if (!def) throw new Error(`Unknown pet item "${itemKey}". Shop: ${Object.keys(PET_ITEMS).join(', ')} (see !petshop).`);
  const n = economy.assertPositiveInt(qty, 'Quantity');
  economy.spendMoney(user, def.price * n, `${def.label} x${n}`);
  items.addItem(user, key, n);
  return { item: key, qty: n, total: def.price * n, money: user.money };
}

function petInventory(user) {
  return Object.keys(PET_ITEMS)
    .map((key) => ({ item: key, ...PET_ITEMS[key], qty: items.countItem(user, key) }))
    .filter((e) => e.qty > 0);
}

function equip(user, itemKey) {
  const pet = requirePet(user);
  const key = String(itemKey || '').trim().toLowerCase();
  if (key === 'none' || key === 'off') {
    pet.costume = null;
    return pet;
  }
  const def = PET_ITEMS[key];
  if (!def || !def.costume) {
    throw new Error(`"${itemKey}" isn't a costume. Costumes: ${Object.entries(PET_ITEMS).filter(([, v]) => v.costume).map(([k]) => k).join(', ')} (see !petcostume).`);
  }
  if (items.countItem(user, key) < 1) throw new Error(`You don't own a ${def.label} yet — !petbuy ${key} ($${def.price}).`);
  pet.costume = key;
  applyDelta(pet, { mood: 8 });
  return pet;
}

/* ---------------- social: gift / trade / breed / arena ---------------- */
function removePetAt(user, idx) {
  const [removed] = user.pets.splice(idx, 1);
  if (!user.pets.length) user.activePet = -1;
  else if (idx < user.activePet) user.activePet -= 1;
  else if (idx === user.activePet) user.activePet = Math.min(idx, user.pets.length - 1);
  return removed;
}

function giftPet(user, toUser) {
  if (!toUser || String(toUser.id) === String(user.id)) throw new Error("Gift your pet to a tagged/replied user (not yourself).");
  const pet = requirePet(user);
  if (!toUser.pets) toUser.pets = [];
  if (toUser.pets.length >= MAX_PETS) throw new Error(`${toUser.name}'s kennel is full (${MAX_PETS} max).`);
  const idx = user.pets.indexOf(pet);
  removePetAt(user, idx);
  toUser.pets.push(pet);
  recordDex(toUser, pet.species);
  return pet;
}

function tradePets(user, toUser) {
  if (!toUser || String(toUser.id) === String(user.id)) throw new Error("Trade with a tagged/replied user (not yourself).");
  const mine = requirePet(user);
  const theirs = activePet(toUser);
  if (!theirs) throw new Error(`${toUser.name} has no pet to trade.`);
  user.pets[user.activePet] = theirs;
  toUser.pets[toUser.activePet] = mine;
  recordDex(user, theirs.species);
  recordDex(toUser, mine.species);
  return { mine: theirs, theirs: mine };
}

function breed(user, toUser, babyName, opts = {}) {
  const rng = rngOf(opts);
  if (!toUser || String(toUser.id) === String(user.id)) throw new Error("Breed with a tagged/replied user's pet (not your own kennel).");
  const mine = requirePet(user);
  const theirs = activePet(toUser);
  if (!theirs) throw new Error(`${toUser.name} has no active pet to breed with.`);
  assertNotSick(mine);
  assertNotSick(theirs);
  if (!user.pets) user.pets = [];
  if (user.pets.length >= MAX_PETS) throw new Error(`Your kennel is full (${MAX_PETS} max) — no room for a baby.`);
  economy.spendMoney(user, BREED_FEE, 'the breeding fee');
  economy.spendEnergy(user, 20, opts);
  const species = rng() < 0.5 ? mine.species : theirs.species;
  const trait = rng() < 0.5 ? mine.trait : theirs.trait;
  const name = (babyName && String(babyName).trim()) || `Baby ${mine.name}`;
  const baby = makePet(species, name, opts, {
    trait,
    bonusAtk: Math.floor(((mine.bonusAtk || 0) + (theirs.bonusAtk || 0)) / 2),
    bonusHp: Math.floor(((mine.bonusHp || 0) + (theirs.bonusHp || 0)) / 2),
  });
  mine.lastBredAt = nowOf(opts);
  theirs.lastBredAt = nowOf(opts);
  user.pets.push(baby);
  recordDex(user, species);
  user.stats.petsCaught = (user.stats.petsCaught || 0) + 1;
  user.stats.bred = (user.stats.bred || 0) + 1;
  return { baby, mine, theirs };
}

function arena(user, toUser, opts = {}) {
  const rng = rngOf(opts);
  if (!toUser || String(toUser.id) === String(user.id)) throw new Error("Challenge a tagged/replied user's pet (not your own).");
  const mine = requirePet(user);
  const theirs = activePet(toUser);
  if (!theirs) throw new Error(`${toUser.name} has no active pet to battle.`);
  assertNotSick(mine);
  assertNotSick(theirs);
  economy.spendEnergy(user, 10, opts);
  spendPetEnergy(mine, 15, opts);
  const { win, rounds } = simulate(petStats(mine), petStats(theirs), rng);
  mine.battles = (mine.battles || 0) + 1;
  theirs.battles = (theirs.battles || 0) + 1;
  const winner = win ? mine : theirs;
  const loser = win ? theirs : mine;
  winner.wins = (winner.wins || 0) + 1;
  const xpGain = 30;
  addPetXp(winner, xpGain);
  winner.bond = (winner.bond || 0) + 2;
  applyDelta(winner, { hunger: -8, thirst: -10, mood: 8 });
  applyDelta(loser, { hunger: -15, thirst: -12, mood: -10 });
  if (win) bumpPetQuest(user, 'win');
  user.stats.arenaWins = (user.stats.arenaWins || 0) + (win ? 1 : 0);
  return {
    win, rounds,
    mine, theirs,
    opponent: theirs, opponentOwner: toUser.name,
    xpGain,
  };
}

/* ---------------- contests & shows ---------------- */
function contest(user, mode, opts = {}) {
  const rng = rngOf(opts);
  const pet = requirePet(user);
  assertNotSick(pet);
  const m = mode === 'show' ? 'show' : 'talent';
  const today = economy.dayString(nowOf(opts));
  if (!pet.contestDates) pet.contestDates = {};
  if (pet.contestDates[m] === today) {
    throw new Error(`${pet.name} already entered ${m === 'show' ? 'a show' : 'a competition'} today — try again tomorrow!`);
  }
  economy.spendEnergy(user, 10, opts);
  spendPetEnergy(pet, 10, opts);
  pet.contestDates[m] = today;

  let score;
  if (m === 'show') {
    score = (pet.costume ? 35 : 0) + (pet.mood || 0) * 0.8 + (pet.bond || 0) * 1.5 + (pet.level || 1) * 3 + rng() * 30;
  } else {
    score = (pet.level || 1) * 10 + (pet.bond || 0) * 2 + (pet.tricks || []).length * 15 + (pet.mood || 0) / 2 + rng() * 30;
  }
  const oppBase = m === 'show' ? 30 : 50;
  const oppSpread = m === 'show' ? 90 : 110;
  const opponents = [0, 1, 2].map(() => oppBase + rng() * oppSpread);
  const placement = 1 + opponents.filter((s) => s > score).length;
  const prizes = { 1: 6000, 2: 2500, 3: 1000, 4: 250 };
  const money = prizes[placement] || 25;
  economy.addMoney(user, money);
  let prizeItem = null;
  if (placement === 1) { items.addItem(user, 'pet_food', 1); prizeItem = 'pet_food'; }
  addPetXp(pet, placement === 1 ? 40 : 15);
  applyDelta(pet, { hunger: -8, thirst: -10, mood: placement === 1 ? 12 : 4 });
  pet.battles = (pet.battles || 0) + 0; // contests are not battles; wins tracked separately
  user.stats.contests = (user.stats.contests || 0) + 1;
  if (placement === 1) user.stats.contestWins = (user.stats.contestWins || 0) + 1;
  return { mode: m, placement, score: Math.round(score), money, prizeItem, pet };
}

/* ---------------- hunting together / adventure / legend ---------------- */
function huntWithPet(user, opts = {}) {
  const rng = rngOf(opts);
  const pet = requirePet(user);
  assertNotSick(pet);
  economy.spendEnergy(user, 12, opts);
  spendPetEnergy(pet, 20, opts);
  const loot = items.rollLoot(user, 'hunt', opts);
  let bonusLoot = null;
  const bonusChance = Math.min(0.5, 0.05 + (pet.level || 1) * 0.02 + (pet.bond || 0) * 0.002);
  if (rng() < bonusChance) bonusLoot = items.rollLoot(user, 'hunt', opts);
  addPetXp(pet, 20);
  economy.addSkillXp(user, 'hunt', 10);
  applyDelta(pet, { hunger: -15, thirst: -18, mood: 8 });
  pet.bond = (pet.bond || 0) + 1;
  bumpPetQuest(user, 'hunt');
  user.stats.huntsWithPet = (user.stats.huntsWithPet || 0) + 1;
  return {
    pet, loot: { item: loot.item, name: items.nameOf(loot.item), rare: loot.rare },
    bonusLoot: bonusLoot ? { item: bonusLoot.item, name: items.nameOf(bonusLoot.item), rare: bonusLoot.rare } : null,
  };
}

function adventure(user, opts = {}) {
  const rng = rngOf(opts);
  const pet = requirePet(user);
  assertNotSick(pet);
  economy.spendEnergy(user, 15, opts);
  spendPetEnergy(pet, 15, opts);
  const roll = rng();
  const out = { pet, money: 0, item: null, petXp: 0, gems: 0, kind: null, title: '', text: '' };

  if (roll < 0.25) {
    out.money = economy.randInt(rng, 1000, 4000);
    economy.addMoney(user, out.money);
    out.kind = 'money';
    out.title = '🗺️ Hidden stash!';
    out.text = `${pet.name} sniffed out a buried stash of $${out.money}!`;
  } else if (roll < 0.45) {
    const found = ['berry', 'herb', 'honey'][Math.floor(rng() * 3) % 3];
    items.addItem(user, found, 1);
    out.item = found;
    out.kind = 'item';
    out.title = '🌿 Foraged!';
    out.text = `${pet.name} found you some ${items.nameOf(found)}.`;
  } else if (roll < 0.65) {
    out.petXp = 30;
    addPetXp(pet, 30);
    applyDelta(pet, { mood: 10 });
    out.kind = 'xp';
    out.title = '🏔️ New ground!';
    out.text = `${pet.name} thrived on the trail (+30 pet XP).`;
  } else if (roll < 0.8) {
    applyDelta(pet, { hunger: -20, thirst: -20, mood: -10 });
    out.petXp = 10;
    addPetXp(pet, 10);
    out.kind = 'ambush';
    out.title = '⚔️ Ambush!';
    out.text = `Wild animals ambushed you! ${pet.name} fought them off (+10 XP) but is hungry and thirsty.`;
  } else if (roll < 0.92) {
    out.gems = 1;
    user.gems = (user.gems || 0) + 1;
    out.money = 1000;
    economy.addMoney(user, 1000);
    applyDelta(pet, { mood: 12 });
    out.kind = 'gems';
    out.title = '💎 Glittering cave!';
    out.text = `${pet.name} led you to a gem (+1💎) and $100 in old coins.`;
  } else {
    applyDelta(pet, { mood: 20, energy: 25, hunger: -10 });
    out.kind = 'rest';
    out.title = '🌼 Perfect picnic spot';
    out.text = `${pet.name} had a lovely rest (+mood, +energy).`;
  }
  pet.bond = (pet.bond || 0) + 2;
  user.stats.adventures = (user.stats.adventures || 0) + 1;
  return out;
}

function legend(user, opts = {}) {
  const rng = rngOf(opts);
  const pet = requirePet(user);
  assertNotSick(pet);
  if ((pet.level || 1) < 3) throw new Error(`${pet.name} should be at least level 3 before facing a legend.`);
  economy.spendEnergy(user, 20, opts);
  spendPetEnergy(pet, 25, opts);
  const legendSpecies = ['dragon', 'phoenix', 'elderdragon'][Math.floor(rng() * 3) % 3];
  const legStats = petStats({ species: legendSpecies, level: (pet.level || 1) + 3 });
  const mine = petStats(pet);
  // Legends are sturdy: they hit with the attacker's pace but far more hp.
  const { win, rounds } = simulate(mine, { maxHp: Math.round(legStats.maxHp * 1.6), atk: legStats.atk, def: legStats.def }, rng);
  pet.battles = (pet.battles || 0) + 1;
  let money = 0;
  let gems = 0;
  let xpGain = 15;
  if (win) {
    pet.wins = (pet.wins || 0) + 1;
    xpGain = 80;
    addPetXp(pet, xpGain);
    money = 15000;
    gems = 2;
    economy.addMoney(user, money);
    user.gems = (user.gems || 0) + gems;
    recordDex(user, legendSpecies);
    bumpPetQuest(user, 'win');
    applyDelta(pet, { hunger: -20, thirst: -20, mood: 15 });
    user.stats.legendWins = (user.stats.legendWins || 0) + 1;
  } else {
    addPetXp(pet, xpGain);
    applyDelta(pet, { hunger: -25, thirst: -25, mood: -15 });
  }
  user.stats.legendAttempts = (user.stats.legendAttempts || 0) + 1;
  return {
    win, rounds, pet,
    legendSpecies, legendLabel: SPECIES[legendSpecies].label, legendEmoji: SPECIES[legendSpecies].emoji,
    xpGain, money, gems,
  };
}

/* ---------------- rescue / release / dex ---------------- */
function rescue(user, opts = {}) {
  const rng = rngOf(opts);
  if (!user.pets) user.pets = [];
  if (user.pets.length >= MAX_PETS) throw new Error(`Your kennel is full (${MAX_PETS} max) — no room for a rescue.`);
  economy.spendEnergy(user, 15, opts);
  if (rng() >= 0.45) {
    return { found: false, pet: null };
  }
  const species = RESCUE_POOL[Math.floor(rng() * RESCUE_POOL.length) % RESCUE_POOL.length];
  const pet = makePet(species, `Stray ${SPECIES[species].label}`, opts, { hunger: 50 });
  user.pets.push(pet);
  if (user.activePet < 0) user.activePet = user.pets.length - 1;
  recordDex(user, species);
  user.stats.petsCaught = (user.stats.petsCaught || 0) + 1;
  user.stats.rescues = (user.stats.rescues || 0) + 1;
  return { found: true, pet };
}

function release(user, confirm) {
  const pet = requirePet(user);
  if (String(confirm || '').toLowerCase() !== 'confirm') {
    throw new Error(`Releasing ${pet.name} is permanent! Confirm with: !petrelease confirm`);
  }
  const idx = user.pets.indexOf(pet);
  removePetAt(user, idx);
  const fee = RELEASE_BASE + (pet.level || 1) * 100;
  economy.addMoney(user, fee);
  user.stats.released = (user.stats.released || 0) + 1;
  return { pet, fee };
}

/* ---------------- death: revive / delete ---------------- */
const REVIVE_COST = 50000; // cash to bring a dead pet back to life

function revivePet(user, index1, opts = {}) {
  const now = nowOf(opts);
  const i = Math.floor(Number(index1)) - 1;
  if (!user.pets || i < 0 || i >= user.pets.length) {
    throw new Error(`No pet #${index1} — see !petlist.`);
  }
  const pet = ensurePet(user.pets[i], now);
  if (!pet.dead) throw new Error(`${pet.name} is not dead — no revival needed.`);
  economy.spendMoney(user, REVIVE_COST, `reviving ${pet.name}`);
  pet.dead = false;
  pet.diedAt = null;
  pet.hungerZeroAt = null;
  pet.hunger = 50;
  pet.thirst = 50;
  pet.mood = 50;
  pet.energy = 50;
  pet.sick = false;
  pet.energyUpdatedAt = now;
  user.stats.petRevivals = (user.stats.petRevivals || 0) + 1;
  return { pet };
}

function deletePet(user, index1) {
  const i = Math.floor(Number(index1)) - 1;
  if (!user.pets || i < 0 || i >= user.pets.length) {
    throw new Error(`No pet #${index1} — see !petlist.`);
  }
  const pet = ensurePet(user.pets[i]);
  if (!pet.dead) throw new Error(`${pet.name} is alive — use !petrelease to release living pets.`);
  const name = pet.name;
  removePetAt(user, i);
  user.stats.petsDeleted = (user.stats.petsDeleted || 0) + 1;
  return { name };
}

/* ---------------- PvP pet fight (reply-based, not safe mode) ---------------- */
function petPower(pet) {
  const st = petStats(pet);
  return st.atk + st.def + (pet.level || 1) * 2 + Math.floor((pet.bond || 0) * 0.5) + (pet.bonusAtk || 0) + Math.floor((pet.bonusHp || 0) / 10);
}

function petFight(user, targetUser, opts = {}) {
  const rng = rngOf(opts);
  if (!targetUser || String(targetUser.id) === String(user.id)) throw new Error("Fight a tagged/replied user's pet (not your own).");
  const mine = requirePet(user);
  const theirs = activePet(targetUser);
  if (!theirs) throw new Error(`${targetUser.name} has no active pet to fight.`);
  if (theirs.dead) throw new Error(`${targetUser.name}'s pet ${theirs.name} is dead — can't fight a dead pet.`);
  // Safety: can't fight someone with petsafe on
  if ((targetUser.settings || {}).petsafe) {
    throw new Error(`${targetUser.name} has pet safety on (!petsafe off to allow fights).`);
  }

  economy.spendEnergy(user, 10, opts);
  spendPetEnergy(mine, 15, opts);
  spendPetEnergy(theirs, 15, opts);

  const myPower = petPower(mine);
  const theirPower = petPower(theirs);
  // Base win chance from power ratio, plus small random upset chance
  const baseChance = myPower / (myPower + theirPower);
  const win = rng() < Math.min(0.9, Math.max(0.1, baseChance + (rng() - 0.5) * 0.2));

  mine.battles = (mine.battles || 0) + 1;
  theirs.battles = (theirs.battles || 0) + 1;
  const winner = win ? mine : theirs;
  const loser = win ? theirs : mine;
  winner.wins = (winner.wins || 0) + 1;
  const xpGain = 25;
  addPetXp(winner, xpGain);
  winner.bond = (winner.bond || 0) + 2;
  applyDelta(winner, { hunger: -8, thirst: -10, mood: 8 });
  applyDelta(loser, { hunger: -15, thirst: -12, mood: -12 });
  user.stats.petFights = (user.stats.petFights || 0) + (win ? 1 : 0);
  targetUser.stats.petFights = (targetUser.stats.petFights || 0) + (win ? 0 : 1);

  return {
    win, rounds: 1,
    mine, theirs,
    opponent: theirs, opponentOwner: targetUser.name,
    myPower, theirPower,
    xpGain,
  };
}

/* ---------------- Turn-based duel combat ---------------- */
function duelTurn(attacker, defender, skillKey, rng = Math.random) {
  const skill = PET_SKILLS[skillKey];
  if (!skill) throw new Error(`Unknown skill "${skillKey}".`);
  if (!attacker.skills || !attacker.skills.includes(skillKey)) {
    throw new Error(`${attacker.name} doesn't know ${skill.name}!`);
  }

  const result = useSkill(attacker, skillKey, defender, rng);

  if (skill.type === 'attack') {
    defender.hunger = Math.max(0, (defender.hunger || 0) - 5);
    defender.thirst = Math.max(0, (defender.thirst || 0) - 5);
    defender.mood = Math.max(0, (defender.mood || 0) - 5);
    // Track HP damage on defender (we track via a temporary field)
    defender._duelHpLost = (defender._duelHpLost || 0) + result.damage;
    if (defender._duelHpLost >= petStats(defender).maxHp) {
      defender._duelHpLost = petStats(defender).maxHp;
    }
    result.defenderHpLeft = Math.max(0, petStats(defender).maxHp - defender._duelHpLost);
  } else if (skill.type === 'heal') {
    attacker._duelHpHealed = (attacker._duelHpHealed || 0) + result.heal;
    const maxHp = petStats(attacker).maxHp;
    const totalHealed = Math.min(attacker._duelHpHealed, maxHp);
    result.attackerHpLeft = Math.min(maxHp, (maxHp - (attacker._duelHpLost || 0)) + totalHealed);
  }

  result.attacker = attacker.name;
  result.defender = defender.name;
  return result;
}

function duelPetHp(pet) {
  const maxHp = petStats(pet).maxHp;
  const lost = pet._duelHpLost || 0;
  const healed = pet._duelHpHealed || 0;
  return Math.max(0, Math.min(maxHp, maxHp - lost + healed));
}

function resetDuelHp(pet) {
  delete pet._duelHpLost;
  delete pet._duelHpHealed;
}

function dexList(user) {
  const dex = ensureDex(user);
  return {
    discovered: dex.length,
    total: Object.keys(SPECIES).length,
    caught: user.stats.petsCaught || 0,
    species: Object.entries(SPECIES).map(([key, s]) => ({
      key, label: s.label, emoji: s.emoji, tier: s.tier, price: s.price,
      discovered: dex.includes(key),
    })),
  };
}

function petRank(allUsers) {
  const rows = [];
  for (const u of allUsers || []) {
    const pet = activePet(u);
    if (!pet) continue;
    const score = (pet.level || 1) * 1000 + (pet.xp || 0) + (pet.bond || 0) * 10 + (pet.wins || 0) * 25;
    rows.push({ pet, ownerName: u.name, score });
  }
  rows.sort((a, b) => b.score - a.score);
  return rows.slice(0, 10).map((r, i) => ({
    rank: i + 1,
    petName: r.pet.name,
    species: r.pet.species,
    label: (SPECIES[r.pet.species] || {}).label || r.pet.species,
    emoji: (SPECIES[r.pet.species] || {}).emoji || '🐾',
    level: r.pet.level || 1,
    wins: r.pet.wins || 0,
    ownerName: r.ownerName,
    score: r.score,
  }));
}

/* ---------------- evolution / rebirth / fusion ---------------- */
function evolve(user) {
  const pet = requirePet(user);
  const evo = EVOLUTIONS[pet.species];
  if (!evo) throw new Error(`${pet.name} the ${(SPECIES[pet.species] || {}).label || pet.species} has no evolution.`);
  if ((pet.level || 1) < evo.level) {
    throw new Error(`${pet.name} must be level ${evo.level} to evolve into a ${SPECIES[evo.to].label} (now Lv.${pet.level}).`);
  }
  economy.spendMoney(user, evo.cost, `the evolution into ${SPECIES[evo.to].label}`);
  const from = pet.species;
  pet.species = evo.to;
  applyDelta(pet, { mood: 10 });
  recordDex(user, evo.to);
  user.stats.evolutions = (user.stats.evolutions || 0) + 1;
  return { pet, from, to: evo.to, cost: evo.cost };
}

function rebirth(user) {
  const pet = requirePet(user);
  if ((pet.level || 1) < 10) throw new Error(`${pet.name} must be level 10 to be reborn (now Lv.${pet.level}). Rebirth resets level/xp but keeps species & name, with permanent stat bonuses.`);
  economy.spendMoney(user, 5000, 'the rebirth ritual');
  pet.level = 1;
  pet.xp = 0;
  pet.rebirths = (pet.rebirths || 0) + 1;
  pet.bonusAtk = (pet.bonusAtk || 0) + 4;
  pet.bonusHp = (pet.bonusHp || 0) + 15;
  pet.hunger = 80; pet.thirst = 100; pet.mood = 70; pet.energy = 100;
  pet.sick = false;
  pet.energyUpdatedAt = Date.now();
  user.stats.rebirths = (user.stats.rebirths || 0) + 1;
  return { pet, rebirths: pet.rebirths };
}

function fusion(user, fodderIndex1, opts = {}) {
  const pet = requirePet(user);
  const idx = Math.floor(Number(fodderIndex1)) - 1;
  if (!user.pets || idx < 0 || idx >= user.pets.length) {
    throw new Error(`No pet #${fodderIndex1} to fuse — see !pets for numbering.`);
  }
  if (idx === user.activePet) throw new Error("That's your active pet — fuse a DIFFERENT pet into it (its number from !pets).");
  const fodder = ensurePet(user.pets[idx]);
  const xpGain = 50 + (fodder.level || 1) * 25;
  pet.bonusAtk = (pet.bonusAtk || 0) + 1;
  pet.bonusHp = (pet.bonusHp || 0) + 8;
  pet.fusions = (pet.fusions || 0) + 1;
  removePetAt(user, idx);
  addPetXp(pet, xpGain);
  pet.bond = (pet.bond || 0) + 3;
  applyDelta(pet, { mood: 5 });
  user.stats.fusions = (user.stats.fusions || 0) + 1;
  return { pet, fodderName: fodder.name, xpGain };
}

/* ---------------- pet daily quest ---------------- */
function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function ensurePetQuest(user, pet, opts = {}) {
  const today = economy.dayString(nowOf(opts));
  if (!pet.quest || pet.quest.date !== today) {
    const idx = hashStr(`${today}|${user.id}`) % PET_QUEST_POOL.length;
    const t = PET_QUEST_POOL[idx];
    pet.quest = { date: today, id: t.id, label: t.label, metric: t.metric, target: t.target, rewardMoney: t.rewardMoney, progress: 0, claimed: false };
  }
  return pet.quest;
}

function bumpPetQuest(user, metric, amount = 1, opts = {}) {
  const pet = activePet(user);
  if (!pet) return null;
  const q = ensurePetQuest(user, pet, opts);
  if (q.metric === metric && !q.claimed) {
    q.progress = Math.min(q.target, q.progress + Math.max(0, Math.floor(amount || 0)));
  }
  return q;
}

function petQuestStatus(user, opts = {}) {
  const pet = requirePet(user);
  const q = ensurePetQuest(user, pet, opts);
  return { pet, quest: { ...q, done: q.progress >= q.target } };
}

function claimPetQuest(user, opts = {}) {
  const pet = requirePet(user);
  const q = ensurePetQuest(user, pet, opts);
  if (q.claimed) throw new Error("Today's pet quest already claimed — new one tomorrow!");
  if (q.progress < q.target) throw new Error(`Pet quest not complete: ${q.label} (${q.progress}/${q.target}).`);
  q.claimed = true;
  economy.addMoney(user, q.rewardMoney);
  addPetXp(pet, 40);
  user.stats.petQuests = (user.stats.petQuests || 0) + 1;
  return { pet, quest: { id: q.id, label: q.label }, rewardMoney: q.rewardMoney, money: user.money };
}

module.exports = {
  SPECIES, EVOLUTIONS, MAX_PETS, PET_FOOD_PRICE, WATER_PRICE, HOTEL_PRICE, VET_PRICE,
  RENAME_PRICE, BREED_FEE, REVIVE_COST, TRAITS, TRICKS, PET_ITEMS, PET_SKILLS, SKILL_BOOK_MAP, RESCUE_POOL, PET_QUEST_POOL,
  makePet, ensurePet, ensureDex, recordDex,
  petStats, addPetXp, activePet, adopt, setActive, rename,
  feed, giveWater, play, train, battleWild, walk, trick, toy,
  heal, hotel, careStatus,
  buyPetItem, petInventory, equip,
  giftPet, tradePets, breed, arena,
  contest, huntWithPet, adventure, legend,
  rescue, release, revivePet, deletePet, dexList, petRank,
  evolve, rebirth, fusion,
  petPower, petFight,
  learnSkill, forgetSkill, useSkill,
  duelTurn, duelPetHp, resetDuelHp,
  ensurePetQuest, bumpPetQuest, petQuestStatus, claimPetQuest,
};
