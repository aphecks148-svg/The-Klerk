'use strict';
const economy = require('./economy');
const items = require('./items');
const gta = require('./gta');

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

module.exports = { MONSTERS, BOSSES, playerStats, battle, heal };
