'use strict';

const POKEMON = [
  { name: 'pikachu', emoji: '⚡', type: 'Electric', rarity: 'common', catchRate: 0.80, cpRange: [50, 150] },
  { name: 'bulbasaur', emoji: '🌱', type: 'Grass', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },
  { name: 'charmander', emoji: '🔥', type: 'Fire', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },
  { name: 'squirtle', emoji: '💧', type: 'Water', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },
  { name: 'eevee', emoji: '🦊', type: 'Normal', rarity: 'uncommon', catchRate: 0.60, cpRange: [60, 160] },
  { name: 'jigglypuff', emoji: '🎈', type: 'Normal', rarity: 'uncommon', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'meowth', emoji: '😺', type: 'Normal', rarity: 'uncommon', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'psyduck', emoji: '🦆', type: 'Water', rarity: 'uncommon', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'machop', emoji: '💪', type: 'Fighting', rarity: 'uncommon', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'abra', emoji: '🔮', type: 'Psychic', rarity: 'uncommon', catchRate: 0.50, cpRange: [60, 160] },
  { name: 'geodude', emoji: '🪨', type: 'Rock', rarity: 'uncommon', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'magikarp', emoji: '🐟', type: 'Water', rarity: 'common', catchRate: 0.90, cpRange: [20, 80] },
  { name: 'snorlax', emoji: '😴', type: 'Normal', rarity: 'rare', catchRate: 0.30, cpRange: [200, 400] },
  { name: 'dragonite', emoji: '🐉', type: 'Dragon', rarity: 'rare', catchRate: 0.25, cpRange: [250, 450] },
  { name: 'charizard', emoji: '🐉', type: 'Fire/Flying', rarity: 'rare', catchRate: 0.25, cpRange: [250, 450] },
  { name: 'blastoise', emoji: '🐢', type: 'Water', rarity: 'rare', catchRate: 0.25, cpRange: [250, 450] },
  { name: 'venusaur', emoji: '🌿', type: 'Grass/Poison', rarity: 'rare', catchRate: 0.25, cpRange: [250, 450] },
  { name: 'mewtwo', emoji: '🧬', type: 'Psychic', rarity: 'legendary', catchRate: 0.10, cpRange: [400, 700] },
  { name: 'lugia', emoji: '🌊', type: 'Psychic/Flying', rarity: 'legendary', catchRate: 0.08, cpRange: [450, 750] },
  { name: 'ho-oh', emoji: '🔥', type: 'Fire/Flying', rarity: 'legendary', catchRate: 0.08, cpRange: [450, 750] },
  { name: 'celebi', emoji: '🌿', type: 'Psychic/Grass', rarity: 'legendary', catchRate: 0.05, cpRange: [400, 800] },
  { name: 'rayquaza', emoji: '🌪️', type: 'Dragon/Flying', rarity: 'legendary', catchRate: 0.05, cpRange: [500, 850] },
  { name: 'gengar', emoji: '👻', type: 'Ghost/Poison', rarity: 'rare', catchRate: 0.22, cpRange: [220, 420] },
  { name: 'alakazam', emoji: '🥄', type: 'Psychic', rarity: 'rare', catchRate: 0.22, cpRange: [220, 420] },
  { name: 'arcanine', emoji: '🐕', type: 'Fire', rarity: 'rare', catchRate: 0.22, cpRange: [220, 420] },
  { name: 'lapras', emoji: '🐳', type: 'Water/Ice', rarity: 'rare', catchRate: 0.22, cpRange: [220, 420] },
  { name: 'tyranitar', emoji: '🦖', type: 'Rock/Dark', rarity: 'legendary', catchRate: 0.08, cpRange: [450, 750] },
];

const RARITY_LABEL = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  legendary: 'Legendary',
};

const SPAWN_INTERVAL_MIN = 15;
const SPAWN_WINDOW_MIN = 5;

function randInt(rng, min, max) { return min + Math.floor(rng() * (max - min + 1)); }

function randomPokemon(rng) {
  const roll = rng();
  let pool = POKEMON;
  if (roll < 0.02) pool = POKEMON.filter((p) => p.rarity === 'legendary');
  else if (roll < 0.12) pool = POKEMON.filter((p) => p.rarity === 'rare');
  else if (roll < 0.35) pool = POKEMON.filter((p) => p.rarity === 'uncommon');
  else pool = POKEMON.filter((p) => p.rarity === 'common');
  return pool[Math.floor(rng() * pool.length)];
}

function spawnPokemon(group, rng = Math.random, now = Date.now()) {
  const p = randomPokemon(rng);
  const cp = randInt(rng, p.cpRange[0], p.cpRange[1]);
  group.pokemonSpawn = {
    active: true,
    name: p.name,
    emoji: p.emoji,
    type: p.type,
    rarity: p.rarity,
    catchRate: p.catchRate,
    cp,
    spawnAt: now,
    expiresAt: now + SPAWN_WINDOW_MIN * 60000,
  };
  group.pokemonLastSpawnAt = now;
  return group.pokemonSpawn;
}

function tryCatch(group, user, guess, rng = Math.random, now = Date.now()) {
  const spawn = group.pokemonSpawn;
  if (!spawn || !spawn.active) return { caught: false, error: 'No pokemon is currently spawning here.' };
  if (now > spawn.expiresAt) {
    group.pokemonSpawn = null;
    return { caught: false, error: 'That pokemon already fled.' };
  }
  if (String(guess).trim().toLowerCase() !== spawn.name) {
    return { caught: false, error: `Wrong name! The pokemon is ${spawn.name}.` };
  }
  const caught = rng() < spawn.catchRate;
  if (caught) {
    if (!user.pokemon) user.pokemon = [];
    user.pokemon.push({
      name: spawn.name,
      emoji: spawn.emoji,
      type: spawn.type,
      cp: spawn.cp,
      caughtAt: now,
    });
    user.pokemonCaught = (user.pokemonCaught || 0) + 1;
    group.pokemonSpawn = null;
    return { caught: true, pokemon: spawn.name, emoji: spawn.emoji, cp: spawn.cp, rarity: spawn.rarity };
  }
  return { caught: false, error: `${spawn.emoji} ${spawn.name} broke free! Try again.` };
}

function releasePokemon(user, name) {
  if (!user.pokemon || !user.pokemon.length) throw new Error("You don't have any pokemon.");
  const key = String(name).toLowerCase();
  const idx = user.pokemon.findIndex((p) => p.name.toLowerCase() === key);
  if (idx < 0) throw new Error(`You don't have a ${name}.`);
  const [released] = user.pokemon.splice(idx, 1);
  user.pokemonCaught = Math.max(0, (user.pokemonCaught || 1) - 1);
  return released;
}

function pokemonStats(user) {
  const list = user.pokemon || [];
  const counts = {};
  for (const p of list) counts[p.rarity] = (counts[p.rarity] || 0) + 1;
  const totalCp = list.reduce((s, p) => s + (p.cp || 0), 0);
  const avgCp = list.length ? Math.floor(totalCp / list.length) : 0;
  const strongest = list.reduce((best, p) => (p.cp || 0) > (best.cp || 0) ? p : best, null);
  return {
    total: list.length,
    counts,
    totalCp,
    avgCp,
    strongest,
  };
}

module.exports = { POKEMON, RARITY_LABEL, SPAWN_INTERVAL_MIN, SPAWN_WINDOW_MIN, randomPokemon, spawnPokemon, tryCatch, releasePokemon, pokemonStats };
