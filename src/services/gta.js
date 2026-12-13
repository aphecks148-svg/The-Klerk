'use strict';
const economy = require('./economy');
const { duration } = require('../core/helpers');

/**
 * GTA street-life system: straight jobs pay honest cash, crime and heists
 * pay better but raise your wanted level and can land you in jail. Cars and
 * weapons are bought once into the same wallet, weapons quietly improve
 * your odds everywhere (crime, heists, even RPG battles).
 */
const JOBS = {
  taxi: { label: 'Taxi driver', emoji: '🚕', min: 80, max: 190, energy: 12 },
  courier: { label: 'Courier', emoji: '📦', min: 130, max: 280, energy: 15 },
  delivery: { label: 'Delivery runner', emoji: '🛵', min: 110, max: 240, energy: 14 },
  racer: { label: 'Street racer', emoji: '🏎️', min: 200, max: 520, energy: 18, wantedChance: 0.25 },
};

const CARS = {
  hustler: { label: 'Street Hustler', emoji: '🚗', price: 400 },
  muscle: { label: 'Muscle Car', emoji: '🚙', price: 2500 },
  sport: { label: 'Sport Coupe', emoji: '🏎️', price: 9000 },
  hyper: { label: 'Hyper GT', emoji: '🏁', price: 25000 },
};

const WEAPONS = {
  bat: { label: 'Baseball Bat', emoji: '🏏', price: 150, bonus: 0.02, atk: 2 },
  pistol: { label: 'Pistol', emoji: '🔫', price: 800, bonus: 0.05, atk: 5 },
  smg: { label: 'SMG', emoji: '💥', price: 3000, bonus: 0.09, atk: 9 },
  rifle: { label: 'Rifle', emoji: '🎯', price: 10000, bonus: 0.14, atk: 14 },
};

function isJailed(user, now = Date.now()) {
  return (user.jailUntil || 0) > now;
}

function assertFree(user, now = Date.now()) {
  if (isJailed(user, now)) {
    throw new Error(`You're in jail for ${duration(user.jailUntil - now)} more. !bribe costs $500 to walk free.`);
  }
}

function weaponBonus(user) {
  const w = user.weapon && WEAPONS[user.weapon];
  return w ? w.bonus : 0;
}
function weaponAtk(user) {
  const w = user.weapon && WEAPONS[user.weapon];
  return w ? w.atk : 0;
}

function sendToJail(user, opts, multiplier = 1) {
  const t = { ...economy.DEFAULT_TUNING, ...(opts.tuning || {}) };
  const now = opts.now != null ? opts.now : Date.now();
  user.jailUntil = now + t.jailMinutes * multiplier * 60000;
  user.wanted = 0;
  return user.jailUntil - now;
}

function doJob(user, jobKey, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  const job = JOBS[String(jobKey || '').toLowerCase()];
  if (!job) throw new Error(`Unknown job "${jobKey}". Jobs: ${Object.keys(JOBS).join(', ')}.`);
  assertFree(user, now);
  economy.spendEnergy(user, job.energy, opts);
  const pay = economy.randInt(rng, job.min, job.max) + (user.level || 1) * 3;
  economy.addMoney(user, pay);
  economy.addSkillXp(user, 'gta', 10);
  economy.addXP(user, 8);
  let wantedUp = false;
  if (job.wantedChance && rng() < job.wantedChance) {
    user.wanted = Math.min(5, (user.wanted || 0) + 1);
    wantedUp = true;
  }
  user.stats.gtaJobs = (user.stats.gtaJobs || 0) + 1;
  return { job: jobKey, label: job.label, emoji: job.emoji, pay, wantedUp, wanted: user.wanted || 0 };
}

function crimeChance(user) {
  return Math.max(0.3, 0.72 - (user.wanted || 0) * 0.04) + weaponBonus(user);
}

function crime(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  economy.spendEnergy(user, 12, opts);
  const success = rng() < crimeChance(user);
  if (success) {
    const pay = economy.randInt(rng, 250, 750);
    economy.addMoney(user, pay);
    economy.addSkillXp(user, 'gta', 14);
    economy.addXP(user, 12);
    user.wanted = Math.min(5, (user.wanted || 0) + 1);
    user.stats.crimes = (user.stats.crimes || 0) + 1;
    return { success, pay, wanted: user.wanted, jailMs: 0 };
  }
  const jailMs = sendToJail(user, opts, 1);
  user.stats.jailed = (user.stats.jailed || 0) + 1;
  return { success, pay: 0, wanted: 0, jailMs };
}

function heist(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  economy.spendEnergy(user, 20, opts);
  const chance = 0.45 + weaponBonus(user);
  if (rng() < chance) {
    const pay = economy.randInt(rng, 1000, 3500);
    economy.addMoney(user, pay);
    const gems = rng() < 0.2 ? economy.randInt(rng, 1, 3) : 0;
    if (gems) user.gems = (user.gems || 0) + gems;
    economy.addSkillXp(user, 'gta', 25);
    economy.addXP(user, 20);
    user.wanted = Math.min(5, (user.wanted || 0) + 2);
    user.stats.heists = (user.stats.heists || 0) + 1;
    return { success: true, pay, gems, wanted: user.wanted, jailMs: 0, fine: 0 };
  }
  const jailMs = sendToJail(user, opts, 2);
  const fine = Math.min(user.money || 0, 400);
  user.money -= fine;
  user.stats.jailed = (user.stats.jailed || 0) + 1;
  return { success: false, pay: 0, gems: 0, wanted: 0, jailMs, fine };
}

function race(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  if (!user.car) throw new Error("You need a car to race — see !garage / !buycar.");
  economy.spendEnergy(user, 15, opts);
  economy.spendMoney(user, 100, 'the race entry fee');
  const carBonus = { hustler: 0.45, muscle: 0.55, sport: 0.65, hyper: 0.78 }[user.car] || 0.45;
  const win = rng() < carBonus;
  const payout = win ? 350 : 0;
  if (win) economy.addMoney(user, payout);
  economy.addSkillXp(user, 'gta', win ? 16 : 8);
  if (win) economy.addXP(user, 12);
  user.stats.races = (user.stats.races || 0) + 1;
  if (win) user.stats.raceWins = (user.stats.raceWins || 0) + 1;
  return { win, payout, car: user.car };
}

/** Bribe your way out of jail, or pay off your wanted level. */
function bribe(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  if (isJailed(user, now)) {
    economy.spendMoney(user, 500, 'the bribe');
    user.jailUntil = 0;
    user.wanted = 0;
    return { freedFromJail: true, cost: 500 };
  }
  if ((user.wanted || 0) > 0) {
    const cost = user.wanted * 300;
    economy.spendMoney(user, cost, 'the bribe');
    user.wanted = 0;
    return { freedFromJail: false, cost };
  }
  throw new Error("Nothing to bribe — you're clean (no jail time, no wanted level).");
}

function buyCar(user, key) {
  const car = CARS[String(key || '').toLowerCase()];
  if (!car) throw new Error(`Unknown car "${key}". For sale: ${Object.keys(CARS).join(', ')}.`);
  economy.spendMoney(user, car.price, `the ${car.label}`);
  user.car = String(key).toLowerCase();
  return user.car;
}

function buyWeapon(user, key) {
  const w = WEAPONS[String(key || '').toLowerCase()];
  if (!w) throw new Error(`Unknown weapon "${key}". For sale: ${Object.keys(WEAPONS).join(', ')}.`);
  economy.spendMoney(user, w.price, `the ${w.label}`);
  user.weapon = String(key).toLowerCase();
  return user.weapon;
}

function garageStatus(user, now = Date.now()) {
  return {
    car: user.car ? { key: user.car, ...CARS[user.car] } : null,
    weapon: user.weapon ? { key: user.weapon, ...WEAPONS[user.weapon] } : null,
    wanted: user.wanted || 0,
    jailed: isJailed(user, now),
    jailRemainingMs: Math.max(0, (user.jailUntil || 0) - now),
  };
}

module.exports = {
  JOBS, CARS, WEAPONS,
  isJailed, assertFree, weaponBonus, weaponAtk, crimeChance,
  doJob, crime, heist, race, bribe, buyCar, buyWeapon, garageStatus,
};
