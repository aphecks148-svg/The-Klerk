'use strict';
const economy = require('./economy');
const items = require('./items');
const gta = require('./gta');
const petsSvc = require('./pets');

/**
 * RPG core: turn-based auto-battles against level-scaled monsters, plus one
 * daily boss. Player HP persists on the user doc and regens over time
 * (economy.regen), so healing, resting and leveling all matter. Your GTA
 * weapon adds attack — systems feeding each other again.
 */
const MONSTERS = [
  { name: 'Slime', emoji: '🟢' }, { name: 'Goblin', emoji: '👺' }, { name: 'Wild Rat', emoji: '🐀' },
  { name: 'Stone Golem', emoji: '🗿' }, { name: 'Dark Wolf', emoji: '🐺' }, { name: 'Skeleton', emoji: '💀' },
  { name: 'Orc Brute', emoji: '👹' }, { name: 'Venom Spider', emoji: '🕷️' }, { name: 'Fire Imp', emoji: '🔥' },
  { name: 'Shadow Knight', emoji: '🛡️' },
];
const BOSSES = [
  { name: 'Bloodfang Alpha', emoji: '🐺' }, { name: 'Dreadnought Golem', emoji: '🗿' },
  { name: 'Abyssal Kraken', emoji: '🦑' }, { name: 'Ember Drake', emoji: '🐲' },
];

function playerStats(user) {
  economy.ensureHp(user);
  return {
    maxHp: economy.maxHp(user),
    hp: user.hp,
    atk: 10 + (user.level || 1) * 4 + gta.weaponAtk(user),
    def: (user.level || 1) * 2,
  };
}

function battle(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  const boss = !!opts.boss;
  economy.regen(user, opts);
  economy.ensureHp(user);
  if (user.hp <= 0) throw new Error("You're knocked out — !heal to get back up.");
  if (boss) {
    const today = economy.dayString(now);
    if (user.stats.lastBossDate === today) {
      throw new Error("You've already beaten today's boss — a new one appears tomorrow!");
    }
  }
  economy.spendEnergy(user, boss ? 25 : 15, opts);

  const pool = boss ? BOSSES : MONSTERS;
  const base = pool[Math.floor(rng() * pool.length) % pool.length];
  const mLevel = Math.max(1, (user.level || 1) + Math.floor(rng() * 3) - 1 + (boss ? 2 : 0));
  const monster = {
    name: base.name,
    emoji: base.emoji,
    level: mLevel,
    maxHp: Math.round((40 + mLevel * 18) * (boss ? 2.2 : 1)),
    atk: Math.round((6 + mLevel * 3) * (boss ? 1.4 : 1)),
    def: Math.floor(mLevel / 2),
  };

  const ps = playerStats(user);
  let php = ps.hp;
  let mhp = monster.maxHp;
  const log = [];
  let rounds = 0;
  while (php > 0 && mhp > 0 && rounds < 30) {
    rounds += 1;
    const pdmg = Math.max(1, ps.atk + Math.floor(rng() * 6) - monster.def);
    mhp -= pdmg;
    if (mhp > 0 && log.length < 8) log.push(`R${rounds}: you strike ${monster.name} for ${pdmg}`);
    if (mhp <= 0) break;
    const mdmg = Math.max(1, monster.atk + Math.floor(rng() * 5) - ps.def);
    php -= mdmg;
    if (log.length < 8) log.push(`R${rounds}: ${monster.name} hits you for ${mdmg}`);
  }
  const win = mhp <= 0;
  user.hp = Math.max(0, php);

  let money = 0;
  let xp = 8;
  let gems = 0;
  let loot = null;
  if (win) {
    money = Math.round((mLevel * 30 + economy.randInt(rng, 20, 120)) * (boss ? 4 : 1));
    xp = 25 + mLevel * 8 + (boss ? 80 : 0);
    economy.addMoney(user, money);
    economy.addSkillXp(user, 'rpg', boss ? 30 : 12);
    if (boss) {
      gems = 2;
      user.gems = (user.gems || 0) + gems;
      user.stats.lastBossDate = economy.dayString(now);
      user.stats.bossesBeat = (user.stats.bossesBeat || 0) + 1;
      loot = items.rollLoot(user, 'mine', opts); // boss drops ore
    } else if (rng() < 0.3) {
      loot = items.rollLoot(user, 'hunt', opts);
    }
    user.stats.battlesWon = (user.stats.battlesWon || 0) + 1;
  }
  economy.addXP(user, xp);
  user.stats.battles = (user.stats.battles || 0) + 1;
  return {
    boss, win, rounds, log,
    monster: { name: monster.name, emoji: monster.emoji, level: monster.level },
    xp, money, gems,
    loot: loot ? { item: loot.item, name: items.nameOf(loot.item), rare: loot.rare } : null,
    hpLeft: user.hp,
    maxHp: economy.maxHp(user),
  };
}

function heal(user) {
  economy.ensureHp(user);
  const cost = 50 + (user.level || 1) * 10;
  if (user.hp >= economy.maxHp(user)) throw new Error("You're already at full health!");
  economy.spendMoney(user, cost, 'healing');
  user.hp = economy.maxHp(user);
  return { cost, hp: user.hp, maxHp: economy.maxHp(user) };
}

function usePotion(user) {
  economy.ensureHp(user);
  if (user.hp >= economy.maxHp(user)) throw new Error("You're already at full health!");
  const have = items.countItem(user, 'potion');
  if (!have) throw new Error("You don't have any potions — buy one with !buypotion.");
  items.removeItem(user, 'potion', 1);
  const healAmount = Math.floor(economy.maxHp(user) * 0.5);
  user.hp = Math.min(economy.maxHp(user), user.hp + healAmount);
  return { hp: user.hp, maxHp: economy.maxHp(user), healed: healAmount };
}

/* Pick the best skill for a pet in duel: heal when low HP, else strongest attack. */
function pickSkill(pet, hpPct, rng) {
  const skills = pet.skills || [];
  if (skills.length === 0) return null;
  // Heal when below half HP and heal is known
  if (hpPct < 0.5 && skills.includes('heal')) return 'heal';
  // Otherwise use the strongest known attack skill (power matches PET_SKILLS)
  const attackSkills = ['tackle', 'ember', 'watergun', 'quick'].filter((s) => skills.includes(s));
  if (attackSkills.length > 0) {
    const powers = { tackle: 12, ember: 15, watergun: 15, quick: 10 };
    attackSkills.sort((a, b) => powers[b] - powers[a]);
    return attackSkills[0];
  }
  // Fallback to any known skill
  return skills[0];
}

function duel(user, target, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  if (!target || !target.id) throw new Error('Tag who you want to duel (or reply to their message).');
  if (String(target.id) === String(user.id)) throw new Error("You can't duel yourself.");
  economy.regen(user, opts);
  economy.ensureHp(user);
  economy.ensureHp(target);
  if (user.hp <= 0) throw new Error("You're knocked out — !heal first.");
  if (target.hp <= 0) throw new Error(`${target.name} is knocked out and can't duel.`);
  economy.spendEnergy(user, 10, opts);

  // Both combatants field their active pet using learned skills
  const myPet = petsSvc.activePet(user);
  const theirPet = petsSvc.activePet(target);
  if (!myPet) throw new Error(`You need an active pet to duel — adopt one with !adopt.`);
  if (!theirPet) throw new Error(`${target.name} has no active pet to duel.`);
  if ((myPet.skills || []).length === 0) throw new Error(`${myPet.name} knows no skills — teach some with !petskills learn.`);
  if ((theirPet.skills || []).length === 0) throw new Error(`${theirPet.name} knows no skills.`);

  // Turn-based pet skill combat (challenger goes first, 5 turns each = 10 max)
  let myHp = petsSvc.petStats(myPet).maxHp;
  let theirHp = petsSvc.petStats(theirPet).maxHp;
  const log = [];
  let turns = 0;
  const maxTurns = 10;
  let challengerTurn = true;
  let draw = false;

  while (myHp > 0 && theirHp > 0 && turns < maxTurns) {
    turns += 1;
    const attacker = challengerTurn ? myPet : theirPet;
    const defender = challengerTurn ? theirPet : myPet;

    const skillKey = pickSkill(attacker, challengerTurn ? myHp / petsSvc.petStats(myPet).maxHp : theirHp / petsSvc.petStats(theirPet).maxHp, rng);
    const result = petsSvc.duelTurn(attacker, defender, skillKey, rng);

    if (result.defenderHpLeft != null) {
      if (challengerTurn) theirHp = result.defenderHpLeft; else myHp = result.defenderHpLeft;
    }
    if (result.attackerHpLeft != null) {
      if (challengerTurn) myHp = result.attackerHpLeft; else theirHp = result.attackerHpLeft;
    }

    log.push(`T${turns}: ${result.attacker} used ${result.skill.emoji} ${result.skill.name}!`);
    challengerTurn = !challengerTurn;
  }

  const win = theirHp <= 0;
  draw = !win && myHp > 0 && theirHp > 0; // time ran out, both still standing
  // Light HP cost to the human combatants (winner takes little damage, loser takes more; draw splits it)
  const hpCost = draw ? 10 : (win ? 5 : 15);
  user.hp = Math.max(0, user.hp - hpCost);
  target.hp = Math.max(0, target.hp - hpCost);

  const reward = win ? Math.round(50 + (target.level || 1) * 10) : 0;
  if (win) {
    economy.addMoney(user, reward);
    economy.addXP(user, 15);
    user.duelsWon = (user.duelsWon || 0) + 1;
    target.duelsLost = (target.duelsLost || 0) + 1;
    user.arenaRating = Math.min(3000, (user.arenaRating || 1000) + 25);
    target.arenaRating = Math.max(100, (target.arenaRating || 1000) - 25);
  } else if (draw) {
    log.push(`⏱️ Time ran out — draw! Both pets still standing.`);
  } else {
    user.duelsLost = (user.duelsLost || 0) + 1;
    target.duelsWon = (target.duelsWon || 0) + 1;
    user.arenaRating = Math.max(100, (user.arenaRating || 1000) - 25);
    target.arenaRating = Math.min(3000, (target.arenaRating || 1000) + 25);
  }

  petsSvc.resetDuelHp(myPet);
  petsSvc.resetDuelHp(theirPet);

  return { win, draw, rounds: turns, log, reward, hpLeft: user.hp, targetHpLeft: target.hp, maxHp: economy.maxHp(user), monster: { name: target.name, emoji: '⚔️', level: target.level || 1 } };
}

function arenaRanking(users) {
  return users
    .filter((u) => (u.duelsWon || 0) + (u.duelsLost || 0) > 0)
    .map((u) => ({ name: u.name, rating: u.arenaRating || 1000, wins: u.duelsWon || 0, losses: u.duelsLost || 0 }))
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins).slice(0, 10);
}

function monsterHunt(user, monsterName, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  economy.regen(user, opts);
  economy.ensureHp(user);
  if (user.hp <= 0) throw new Error("You're knocked out — !heal first.");
  economy.spendEnergy(user, 12, opts);
  const mName = String(monsterName || '').trim();
  const base = MONSTERS.find((m) => m.name.toLowerCase() === mName.toLowerCase());
  if (!base) throw new Error(`Unknown monster "${mName}". Hunt: ${MONSTERS.map((m) => m.name).join(', ')}.`);
  const mLevel = Math.max(1, (user.level || 1) + Math.floor(rng() * 3) - 1);
  const monster = {
    name: base.name,
    emoji: base.emoji,
    level: mLevel,
    maxHp: Math.round(40 + mLevel * 18),
    atk: Math.round(6 + mLevel * 3),
    def: Math.floor(mLevel / 2),
  };
  const ps = playerStats(user);
  let php = ps.hp;
  let mhp = monster.maxHp;
  const log = [];
  let rounds = 0;
  while (php > 0 && mhp > 0 && rounds < 30) {
    rounds += 1;
    const pdmg = Math.max(1, ps.atk + Math.floor(rng() * 6) - monster.def);
    mhp -= pdmg;
    if (log.length < 8) log.push(`R${rounds}: you strike ${monster.name} for ${pdmg}`);
    if (mhp <= 0) break;
    const mdmg = Math.max(1, monster.atk + Math.floor(rng() * 5) - ps.def);
    php -= mdmg;
    if (log.length < 8) log.push(`R${rounds}: ${monster.name} hits you for ${mdmg}`);
  }
  const win = mhp <= 0;
  user.hp = Math.max(0, php);
  let money = 0;
  let xp = 8;
  let loot = null;
  if (win) {
    money = Math.round(mLevel * 30 + economy.randInt(rng, 20, 120));
    xp = 25 + mLevel * 8;
    economy.addMoney(user, money);
    economy.addSkillXp(user, 'rpg', 12);
    if (rng() < 0.3) {
      loot = items.rollLoot(user, 'hunt', opts);
    }
    user.stats.battlesWon = (user.stats.battlesWon || 0) + 1;
  }
  economy.addXP(user, xp);
  user.stats.battles = (user.stats.battles || 0) + 1;
  return { win, rounds, log, monster, xp, money, loot: loot ? { item: loot.item, name: items.nameOf(loot.item), rare: loot.rare } : null, hpLeft: user.hp, maxHp: economy.maxHp(user) };
}

function summon(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  economy.regen(user, opts);
  economy.ensureHp(user);
  if (user.hp <= 0) throw new Error("You're knocked out — !heal first.");
  economy.spendEnergy(user, 20, opts);
  const base = MONSTERS[Math.floor(rng() * MONSTERS.length)];
  const mLevel = Math.max(1, (user.level || 1) + Math.floor(rng() * 4));
  const monster = {
    name: base.name,
    emoji: base.emoji,
    level: mLevel,
    maxHp: Math.round((40 + mLevel * 18) * 1.5),
    atk: Math.round((6 + mLevel * 3) * 1.4),
    def: Math.floor(mLevel / 2),
  };
  const ps = playerStats(user);
  let php = ps.hp;
  let mhp = monster.maxHp;
  const log = [];
  let rounds = 0;
  while (php > 0 && mhp > 0 && rounds < 30) {
    rounds += 1;
    const pdmg = Math.max(1, ps.atk + Math.floor(rng() * 6) - monster.def);
    mhp -= pdmg;
    if (log.length < 8) log.push(`R${rounds}: you strike ${monster.name} for ${pdmg}`);
    if (mhp <= 0) break;
    const mdmg = Math.max(1, monster.atk + Math.floor(rng() * 5) - ps.def);
    php -= mdmg;
    if (log.length < 8) log.push(`R${rounds}: ${monster.name} hits you for ${mdmg}`);
  }
  const win = mhp <= 0;
  user.hp = Math.max(0, php);
  let money = 0;
  let xp = 8;
  let gems = 0;
  let loot = null;
  if (win) {
    money = Math.round(mLevel * 400 + economy.randInt(rng, 500, 2000));
    xp = 40 + mLevel * 10;
    gems = rng() < 0.3 ? 1 : 0;
    if (gems) user.gems = (user.gems || 0) + gems;
    economy.addMoney(user, money);
    economy.addSkillXp(user, 'rpg', 20);
    if (rng() < 0.4) {
      loot = items.rollLoot(user, 'mine', opts);
    }
    user.stats.battlesWon = (user.stats.battlesWon || 0) + 1;
  }
  economy.addXP(user, xp);
  user.stats.battles = (user.stats.battles || 0) + 1;
  return { win, rounds, log, monster, xp, money, gems, loot: loot ? { item: loot.item, name: items.nameOf(loot.item), rare: loot.rare } : null, hpLeft: user.hp, maxHp: economy.maxHp(user) };
}

/* ---------- Guilds ---------- */

function guilds() {
  // In-memory guild registry: guildId -> {name, owner, members:Set, createdAt}
  if (!guilds._byId) guilds._byId = new Map();
  if (!guilds._byUser) guilds._byUser = new Map();
  return { byId: guilds._byId, byUser: guilds._byUser };
}

function guildCreate(user, name, now = Date.now()) {
  if (user.guild) throw new Error(`You're already in a guild — leave first with !guildleave.`);
  if (!name || name.trim().length < 2) throw new Error('Guild name must be at least 2 characters.');
  if (name.trim().length > 30) throw new Error('Guild name must be 30 characters or less.');
  const gid = `g_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const g = { id: gid, name: String(name).trim(), owner: String(user.id), members: new Map([[String(user.id), { role: 'leader', joinedAt: now }]]), createdAt: now };
  const gs = guilds();
  gs.byId.set(gid, g);
  gs.byUser.set(String(user.id), gid);
  user.guild = { id: gid, name: g.name, role: 'leader', since: now };
  return g;
}

function guildJoin(user, guildId, now = Date.now()) {
  if (user.guild) throw new Error(`You're already in a guild — leave first with !guildleave.`);
  const gs = guilds();
  const g = gs.byId.get(String(guildId));
  if (!g) throw new Error(`Guild "${guildId}" not found.`);
  if (g.members.has(String(user.id))) throw new Error("You're already in that guild.");
  if (g.members.size >= 20) throw new Error('That guild is full (20 members max).');
  g.members.set(String(user.id), { role: 'member', joinedAt: now });
  user.guild = { id: g.id, name: g.name, role: 'member', since: now };
  gs.byUser.set(String(user.id), g.id);
  return g;
}

function guildLeave(user) {
  if (!user.guild) throw new Error("You're not in a guild.");
  const gs = guilds();
  const g = gs.byId.get(user.guild.id);
  if (g) {
    g.members.delete(String(user.id));
    if (g.members.size === 0) {
      gs.byId.delete(g.id);
      gs.byUser.delete(String(user.id));
    } else if (String(user.id) === g.owner) {
      // Transfer ownership to first remaining member
      const [nextId] = g.members.keys();
      g.owner = String(nextId);
      g.members.get(String(nextId)).role = 'leader';
    }
  }
  gs.byUser.delete(String(user.id));
  const left = { id: user.guild.id, name: user.guild.name };
  user.guild = null;
  return left;
}

function guildInfo(user) {
  if (!user.guild) throw new Error("You're not in a guild — create one with !guildcreate <name>.");
  const gs = guilds();
  const g = gs.byId.get(user.guild.id);
  if (!g) throw new Error("Your guild no longer exists.");
  const members = [...g.members.entries()].map(([id, info]) => ({
    id, name: info.role, joinedAt: info.joinedAt,
  })).sort((a, b) => (a.id === g.owner ? -1 : 0) - (b.id === g.owner ? -1 : 0));
  return { g, members };
}

/* ---------- Raids ---------- */

function raid(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  const today = economy.dayString(now);
  if (user.stats.lastRaidDate === today) {
    throw new Error("You've already joined today's raid — a new one appears tomorrow!");
  }
  economy.regen(user, opts);
  economy.ensureHp(user);
  if (user.hp <= 0) throw new Error("You're knocked out — !heal first.");
  economy.spendEnergy(user, 40, opts);
  const base = BOSSES[Math.floor(rng() * BOSSES.length)];
  const mLevel = Math.max(1, (user.level || 1) + Math.floor(rng() * 3) + 3);
  const monster = {
    name: base.name,
    emoji: base.emoji,
    level: mLevel,
    maxHp: Math.round((100 + mLevel * 25) * 2),
    atk: Math.round((10 + mLevel * 4) * 1.6),
    def: Math.floor(mLevel / 2),
  };
  const ps = playerStats(user);
  let php = ps.hp;
  let mhp = monster.maxHp;
  const log = [];
  let rounds = 0;
  while (php > 0 && mhp > 0 && rounds < 50) {
    rounds += 1;
    const pdmg = Math.max(1, ps.atk + Math.floor(rng() * 8) - monster.def);
    mhp -= pdmg;
    if (log.length < 8) log.push(`R${rounds}: you strike ${monster.name} for ${pdmg}`);
    if (mhp <= 0) break;
    const mdmg = Math.max(1, monster.atk + Math.floor(rng() * 6) - ps.def);
    php -= mdmg;
    if (log.length < 8) log.push(`R${rounds}: ${monster.name} hits you for ${mdmg}`);
  }
  const win = mhp <= 0;
  user.hp = Math.max(0, php);
  user.stats.lastRaidDate = today;
  let money = 0;
  let xp = 50;
  let gems = 0;
  let loot = null;
  if (win) {
    money = Math.round(mLevel * 600 + economy.randInt(rng, 1000, 4000));
    xp = 150 + mLevel * 15;
    gems = 3;
    user.gems = (user.gems || 0) + gems;
    economy.addMoney(user, money);
    economy.addSkillXp(user, 'rpg', 50);
    loot = items.rollLoot(user, 'mine', opts);
    user.stats.bossesBeat = (user.stats.bossesBeat || 0) + 1;
    user.stats.raidsWon = (user.stats.raidsWon || 0) + 1;
  } else {
    user.stats.raidsLost = (user.stats.raidsLost || 0) + 1;
  }
  economy.addXP(user, xp);
  user.stats.battles = (user.stats.battles || 0) + 1;
  return { win, rounds, log, monster, xp, money, gems, loot: loot ? { item: loot.item, name: items.nameOf(loot.item), rare: loot.rare } : null, hpLeft: user.hp, maxHp: economy.maxHp(user) };
}

module.exports = { MONSTERS, BOSSES, playerStats, battle, heal, usePotion, duel, arenaRanking, monsterHunt, summon, guildCreate, guildJoin, guildLeave, guildInfo, raid };
