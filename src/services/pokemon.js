'use strict';

const POKEMON = [
  /* ---------- Common ---------- */
  { name: 'pikachu', emoji: '⚡', type: 'Electric', rarity: 'common', catchRate: 0.80, cpRange: [50, 150] },
  { name: 'bulbasaur', emoji: '🌱', type: 'Grass', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },
  { name: 'charmander', emoji: '🔥', type: 'Fire', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },
  { name: 'squirtle', emoji: '💧', type: 'Water', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },
  { name: 'eevee', emoji: '🦊', type: 'Normal', rarity: 'common', catchRate: 0.60, cpRange: [60, 160] },
  { name: 'jigglypuff', emoji: '🎈', type: 'Normal', rarity: 'common', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'meowth', emoji: '😺', type: 'Normal', rarity: 'common', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'psyduck', emoji: '🦆', type: 'Water', rarity: 'common', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'machop', emoji: '💪', type: 'Fighting', rarity: 'common', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'abra', emoji: '🔮', type: 'Psychic', rarity: 'common', catchRate: 0.50, cpRange: [60, 160] },
  { name: 'geodude', emoji: '🪨', type: 'Rock', rarity: 'common', catchRate: 0.55, cpRange: [50, 150] },
  { name: 'magikarp', emoji: '🐟', type: 'Water', rarity: 'common', catchRate: 0.90, cpRange: [20, 80] },
  { name: 'caterpie', emoji: '🐛', type: 'Bug', rarity: 'common', catchRate: 0.92, cpRange: [15, 70] },
  { name: 'weedle', emoji: '🐝', type: 'Bug/Poison', rarity: 'common', catchRate: 0.90, cpRange: [15, 70] },
  { name: 'pidgey', emoji: '🐦', type: 'Normal/Flying', rarity: 'common', catchRate: 0.85, cpRange: [30, 100] },
  { name: 'rattata', emoji: '🐭', type: 'Normal', rarity: 'common', catchRate: 0.88, cpRange: [25, 90] },
  { name: 'spearow', emoji: '🐤', type: 'Normal/Flying', rarity: 'common', catchRate: 0.85, cpRange: [30, 100] },
  { name: 'ekans', emoji: '🐍', type: 'Poison', rarity: 'common', catchRate: 0.80, cpRange: [35, 110] },
  { name: 'sandshrew', emoji: '🏜️', type: 'Ground', rarity: 'common', catchRate: 0.78, cpRange: [40, 120] },
  { name: 'nidoran', emoji: '🐹', type: 'Poison', rarity: 'common', catchRate: 0.82, cpRange: [30, 100] },
  { name: 'clefairy', emoji: '🧚', type: 'Fairy', rarity: 'common', catchRate: 0.70, cpRange: [45, 130] },
  { name: 'vulpix', emoji: '🦊', type: 'Fire', rarity: 'common', catchRate: 0.72, cpRange: [40, 120] },
  { name: 'igglybuff', emoji: '🎈', type: 'Normal', rarity: 'common', catchRate: 0.85, cpRange: [20, 90] },
  { name: 'togepi', emoji: '🥚', type: 'Fairy', rarity: 'common', catchRate: 0.75, cpRange: [35, 105] },
  { name: 'sentret', emoji: '🦝', type: 'Normal', rarity: 'common', catchRate: 0.85, cpRange: [25, 95] },
  { name: 'hoothoot', emoji: '🦉', type: 'Normal/Flying', rarity: 'common', catchRate: 0.80, cpRange: [30, 100] },
  { name: 'ledyba', emoji: '🐞', type: 'Bug', rarity: 'common', catchRate: 0.88, cpRange: [20, 85] },
  { name: 'spinarak', emoji: '🕷️', type: 'Bug/Poison', rarity: 'common', catchRate: 0.85, cpRange: [25, 90] },
  { name: 'chinchou', emoji: '🎣', type: 'Water/Electric', rarity: 'common', catchRate: 0.78, cpRange: [35, 105] },
  { name: 'pichu', emoji: '⚡', type: 'Electric', rarity: 'common', catchRate: 0.85, cpRange: [20, 80] },
  { name: 'mudkip', emoji: '💧', type: 'Water', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },
  { name: 'treecko', emoji: '🌱', type: 'Grass', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },
  { name: 'torchic', emoji: '🔥', type: 'Fire', rarity: 'common', catchRate: 0.75, cpRange: [40, 140] },

  /* ---------- Uncommon ---------- */
  { name: 'ivysaur', emoji: '🌿', type: 'Grass/Poison', rarity: 'uncommon', catchRate: 0.60, cpRange: [80, 180] },
  { name: 'charmeleon', emoji: '🔥', type: 'Fire', rarity: 'uncommon', catchRate: 0.60, cpRange: [80, 180] },
  { name: 'wartortle', emoji: '🐢', type: 'Water', rarity: 'uncommon', catchRate: 0.60, cpRange: [80, 180] },
  { name: 'raichu', emoji: '⚡', type: 'Electric', rarity: 'uncommon', catchRate: 0.55, cpRange: [90, 190] },
  { name: 'butterfree', emoji: '🦋', type: 'Bug/Flying', rarity: 'uncommon', catchRate: 0.58, cpRange: [70, 170] },
  { name: 'beedrill', emoji: '🐝', type: 'Bug/Poison', rarity: 'uncommon', catchRate: 0.58, cpRange: [70, 170] },
  { name: 'pidgeotto', emoji: '🐦', type: 'Normal/Flying', rarity: 'uncommon', catchRate: 0.55, cpRange: [75, 175] },
  { name: 'raticate', emoji: '🐭', type: 'Normal', rarity: 'uncommon', catchRate: 0.52, cpRange: [80, 180] },
  { name: 'arbok', emoji: '🐍', type: 'Poison', rarity: 'uncommon', catchRate: 0.55, cpRange: [85, 185] },
  { name: 'sandslash', emoji: '🏜️', type: 'Ground', rarity: 'uncommon', catchRate: 0.55, cpRange: [80, 180] },
  { name: 'nidorina', emoji: '🐹', type: 'Poison', rarity: 'uncommon', catchRate: 0.58, cpRange: [70, 170] },
  { name: 'nidorino', emoji: '🐹', type: 'Poison', rarity: 'uncommon', catchRate: 0.58, cpRange: [70, 170] },
  { name: 'clefable', emoji: '🧚', type: 'Fairy', rarity: 'uncommon', catchRate: 0.52, cpRange: [85, 190] },
  { name: 'ninetales', emoji: '🦊', type: 'Fire', rarity: 'uncommon', catchRate: 0.50, cpRange: [90, 190] },
  { name: 'wigglytuff', emoji: '🎈', type: 'Normal', rarity: 'uncommon', catchRate: 0.52, cpRange: [80, 180] },
  { name: 'golbat', emoji: '🦇', type: 'Poison/Flying', rarity: 'uncommon', catchRate: 0.55, cpRange: [80, 180] },
  { name: 'omanyte', emoji: '🐚', type: 'Rock/Water', rarity: 'uncommon', catchRate: 0.50, cpRange: [90, 190] },
  { name: 'kabuto', emoji: '🐚', type: 'Rock/Water', rarity: 'uncommon', catchRate: 0.50, cpRange: [90, 190] },
  { name: 'snorunt', emoji: '🧊', type: 'Ice', rarity: 'uncommon', catchRate: 0.58, cpRange: [70, 170] },
  { name: 'shroomish', emoji: '🍄', type: 'Grass', rarity: 'uncommon', catchRate: 0.60, cpRange: [75, 175] },
  { name: 'wurmple', emoji: '🐛', type: 'Bug', rarity: 'uncommon', catchRate: 0.62, cpRange: [65, 165] },
  { name: 'lotad', emoji: '🍃', type: 'Water/Grass', rarity: 'uncommon', catchRate: 0.60, cpRange: [70, 170] },
  { name: 'seedot', emoji: '🌰', type: 'Grass', rarity: 'uncommon', catchRate: 0.62, cpRange: [65, 165] },
  { name: 'tailow', emoji: '🐤', type: 'Normal/Flying', rarity: 'uncommon', catchRate: 0.60, cpRange: [70, 170] },

  /* ---------- Rare ---------- */
  { name: 'venusaur', emoji: '🌿', type: 'Grass/Poison', rarity: 'rare', catchRate: 0.25, cpRange: [250, 450] },
  { name: 'charizard', emoji: '🐉', type: 'Fire/Flying', rarity: 'rare', catchRate: 0.25, cpRange: [250, 450] },
  { name: 'blastoise', emoji: '🐢', type: 'Water', rarity: 'rare', catchRate: 0.25, cpRange: [250, 450] },
  { name: 'dragonite', emoji: '🐉', type: 'Dragon', rarity: 'rare', catchRate: 0.25, cpRange: [250, 450] },
  { name: 'snorlax', emoji: '😴', type: 'Normal', rarity: 'rare', catchRate: 0.30, cpRange: [200, 400] },
  { name: 'lapras', emoji: '🐳', type: 'Water/Ice', rarity: 'rare', catchRate: 0.22, cpRange: [220, 420] },
  { name: 'tyranitar', emoji: '🦖', type: 'Rock/Dark', rarity: 'rare', catchRate: 0.20, cpRange: [250, 450] },
  { name: 'gengar', emoji: '👻', type: 'Ghost/Poison', rarity: 'rare', catchRate: 0.22, cpRange: [220, 420] },
  { name: 'alakazam', emoji: '🥄', type: 'Psychic', rarity: 'rare', catchRate: 0.22, cpRange: [220, 420] },
  { name: 'arcanine', emoji: '🐕', type: 'Fire', rarity: 'rare', catchRate: 0.22, cpRange: [220, 420] },
  { name: 'rhydon', emoji: '🦏', type: 'Ground/Rock', rarity: 'rare', catchRate: 0.22, cpRange: [230, 430] },
  { name: 'chansey', emoji: '🥚', type: 'Normal', rarity: 'rare', catchRate: 0.25, cpRange: [210, 410] },
  { name: 'scyther', emoji: '🦗', type: 'Bug/Flying', rarity: 'rare', catchRate: 0.22, cpRange: [240, 440] },
  { name: 'pinsir', emoji: '🦗', type: 'Bug', rarity: 'rare', catchRate: 0.22, cpRange: [230, 430] },
  { name: 'gyarados', emoji: '🐉', type: 'Water/Flying', rarity: 'rare', catchRate: 0.20, cpRange: [260, 460] },
  { name: 'aggron', emoji: '🦖', type: 'Steel/Rock', rarity: 'rare', catchRate: 0.20, cpRange: [240, 440] },
  { name: 'metagross', emoji: '🤖', type: 'Steel/Psychic', rarity: 'rare', catchRate: 0.20, cpRange: [250, 450] },
  { name: 'salamence', emoji: '🐉', type: 'Dragon/Flying', rarity: 'rare', catchRate: 0.19, cpRange: [270, 470] },
  { name: 'gardevoir', emoji: '👗', type: 'Psychic/Fairy', rarity: 'rare', catchRate: 0.22, cpRange: [230, 430] },
  { name: 'blaziken', emoji: '🔥', type: 'Fire/Fighting', rarity: 'rare', catchRate: 0.21, cpRange: [240, 440] },
  { name: 'swampert', emoji: '💧', type: 'Water/Ground', rarity: 'rare', catchRate: 0.21, cpRange: [240, 440] },
  { name: 'sceptile', emoji: '🌿', type: 'Grass', rarity: 'rare', catchRate: 0.21, cpRange: [240, 440] },

  /* ---------- Legendary ---------- */
  { name: 'mewtwo', emoji: '🧬', type: 'Psychic', rarity: 'legendary', catchRate: 0.10, cpRange: [400, 700] },
  { name: 'lugia', emoji: '🌊', type: 'Psychic/Flying', rarity: 'legendary', catchRate: 0.08, cpRange: [450, 750] },
  { name: 'ho-oh', emoji: '🔥', type: 'Fire/Flying', rarity: 'legendary', catchRate: 0.08, cpRange: [450, 750] },
  { name: 'celebi', emoji: '🌿', type: 'Psychic/Grass', rarity: 'legendary', catchRate: 0.05, cpRange: [400, 800] },
  { name: 'rayquaza', emoji: '🌪️', type: 'Dragon/Flying', rarity: 'legendary', catchRate: 0.05, cpRange: [500, 850] },
  { name: 'zapdos', emoji: '⚡', type: 'Electric/Flying', rarity: 'legendary', catchRate: 0.10, cpRange: [400, 700] },
  { name: 'articuno', emoji: '🧊', type: 'Ice/Flying', rarity: 'legendary', catchRate: 0.10, cpRange: [400, 700] },
  { name: 'moltres', emoji: '🔥', type: 'Fire/Flying', rarity: 'legendary', catchRate: 0.10, cpRange: [400, 700] },
  { name: 'raikou', emoji: '⚡', type: 'Electric', rarity: 'legendary', catchRate: 0.09, cpRange: [420, 720] },
  { name: 'entei', emoji: '🔥', type: 'Fire', rarity: 'legendary', catchRate: 0.09, cpRange: [420, 720] },
  { name: 'suicune', emoji: '💧', type: 'Water', rarity: 'legendary', catchRate: 0.09, cpRange: [420, 720] },
  { name: 'latios', emoji: '🐉', type: 'Dragon/Psychic', rarity: 'legendary', catchRate: 0.08, cpRange: [440, 740] },
  { name: 'latias', emoji: '🐉', type: 'Dragon/Psychic', rarity: 'legendary', catchRate: 0.08, cpRange: [440, 740] },
  { name: 'kyogre', emoji: '🌊', type: 'Water', rarity: 'legendary', catchRate: 0.06, cpRange: [480, 780] },
  { name: 'groudon', emoji: '🌋', type: 'Ground', rarity: 'legendary', catchRate: 0.06, cpRange: [480, 780] },
  { name: 'jirachi', emoji: '🌟', type: 'Steel/Psychic', rarity: 'legendary', catchRate: 0.05, cpRange: [450, 850] },
  { name: 'deoxys', emoji: '👽', type: 'Psychic', rarity: 'legendary', catchRate: 0.05, cpRange: [460, 860] },
  { name: 'dialga', emoji: '🔮', type: 'Steel/Dragon', rarity: 'legendary', catchRate: 0.05, cpRange: [500, 850] },
  { name: 'palkia', emoji: '🌌', type: 'Water/Dragon', rarity: 'legendary', catchRate: 0.05, cpRange: [500, 850] },
  { name: 'giratina', emoji: '👻', type: 'Ghost/Dragon', rarity: 'legendary', catchRate: 0.05, cpRange: [500, 850] },
  { name: 'arceus', emoji: '🏆', type: 'Normal', rarity: 'legendary', catchRate: 0.03, cpRange: [600, 900] },
  { name: 'darkrai', emoji: '🌑', type: 'Dark', rarity: 'legendary', catchRate: 0.05, cpRange: [470, 870] },
  { name: 'cresselia', emoji: '🌙', type: 'Psychic', rarity: 'legendary', catchRate: 0.06, cpRange: [460, 860] },
  { name: 'heatran', emoji: '🔥', type: 'Fire/Steel', rarity: 'legendary', catchRate: 0.07, cpRange: [450, 850] },
  { name: 'regirock', emoji: '🪨', type: 'Rock', rarity: 'legendary', catchRate: 0.07, cpRange: [440, 840] },
  { name: 'regice', emoji: '🧊', type: 'Ice', rarity: 'legendary', catchRate: 0.07, cpRange: [440, 840] },
  { name: 'registeel', emoji: '🤖', type: 'Steel', rarity: 'legendary', catchRate: 0.07, cpRange: [440, 840] },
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
