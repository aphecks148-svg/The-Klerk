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
  taxi: { label: 'Taxi driver', emoji: '🚕', min: 800, max: 1900, energy: 12 },
  courier: { label: 'Courier', emoji: '📦', min: 1300, max: 2800, energy: 15 },
  delivery: { label: 'Delivery runner', emoji: '🛵', min: 1100, max: 2400, energy: 14 },
  racer: { label: 'Street racer', emoji: '🏎️', min: 2000, max: 5200, energy: 18, wantedChance: 0.25 },
};

const CARS = {
  hustler: { label: 'Street Hustler', emoji: '🚗', price: 4000 },
  muscle: { label: 'Muscle Car', emoji: '🚙', price: 25000 },
  sport: { label: 'Sport Coupe', emoji: '🏎️', price: 90000 },
  hyper: { label: 'Hyper GT', emoji: '🏁', price: 250000 },
};

const WEAPONS = {
  bat: { label: 'Baseball Bat', emoji: '🏏', price: 1500, bonus: 0.02, atk: 2 },
  pistol: { label: 'Pistol', emoji: '🔫', price: 8000, bonus: 0.05, atk: 5 },
  smg: { label: 'SMG', emoji: '💥', price: 30000, bonus: 0.09, atk: 9 },
  rifle: { label: 'Rifle', emoji: '🎯', price: 100000, bonus: 0.14, atk: 14 },
};

const ARMOR = {
  light: { label: 'Light Armor', emoji: '🛡️', price: 5000, wantedReduction: 0.10, battleDef: 2 },
  medium: { label: 'Medium Armor', emoji: '🛡️🛡️', price: 15000, wantedReduction: 0.20, battleDef: 5 },
  heavy: { label: 'Heavy Armor', emoji: '🛡️🛡️🛡️', price: 50000, wantedReduction: 0.35, battleDef: 10 },
};

const DRAG_RACE = { entry: 2000, payout: 7000, carBonus: { hustler: 0.55, muscle: 0.65, sport: 0.72, hyper: 0.85 } };
const DRIFT_RACE = { entry: 1500, payout: 5000, carBonus: { hustler: 0.50, muscle: 0.60, sport: 0.68, hyper: 0.80 } };

function isJailed(user, now = Date.now()) {
  return (user.jailUntil || 0) > now;
}

function assertFree(user, now = Date.now()) {
  if (isJailed(user, now)) {
    throw new Error(`You're in jail for ${duration(user.jailUntil - now)} more. !bribe costs $5000 to walk free.`);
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
  // DON'T reset wanted level - you should still be wanted after jail
  return user.jailUntil - now;
}

function doJob(user, jobKey, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  const job = JOBS[String(jobKey || '').toLowerCase()];
  if (!job) throw new Error(`Unknown job "${jobKey}". Jobs: ${Object.keys(JOBS).join(', ')}.`);
  assertFree(user, now);
  economy.spendEnergy(user, job.energy, opts);
  const pay = economy.randInt(rng, job.min, job.max) + (user.level || 1) * 30;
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
  const armorReduction = user.armor && ARMOR[user.armor] ? ARMOR[user.armor].wantedReduction : 0;
  return Math.min(1, Math.max(0.3, 0.72 - (user.wanted || 0) * 0.04) + weaponBonus(user) + armorReduction);
}

function armorDef(user) {
  const a = user.armor && ARMOR[user.armor];
  return a ? a.battleDef : 0;
}

function crime(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  economy.spendEnergy(user, 12, opts);
  const success = rng() < crimeChance(user);
  if (success) {
    const pay = economy.randInt(rng, 2500, 7500);
    economy.addMoney(user, pay);
    economy.addSkillXp(user, 'gta', 14);
    economy.addXP(user, 12);
    user.wanted = Math.min(5, (user.wanted || 0) + 1);
    user.stats.crimes = (user.stats.crimes || 0) + 1;
    return { success, pay, wanted: user.wanted, jailMs: 0 };
  }
  const jailMs = sendToJail(user, opts, 1);
  user.stats.jailed = (user.stats.jailed || 0) + 1;
  // Return actual wanted level (not reset to 0) so caller knows player is still wanted
  return { success: false, pay: 0, wanted: user.wanted || 0, jailMs };
}

function heist(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  economy.spendEnergy(user, 20, opts);
  const chance = 0.45 + weaponBonus(user);
  if (rng() < chance) {
    const pay = economy.randInt(rng, 10000, 35000);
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
  const fine = Math.min(user.money || 0, 4000);
  user.money -= fine;
  user.stats.jailed = (user.stats.jailed || 0) + 1;
  // Return actual wanted level (not reset to 0)
  return { success: false, pay: 0, gems: 0, wanted: user.wanted || 0, jailMs, fine };
}

function race(user, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  if (!user.car) throw new Error("You need a car to race — see !garage / !buycar.");
  economy.spendEnergy(user, 15, opts);
  economy.spendMoney(user, 1000, 'the race entry fee');
  const carBonus = { hustler: 0.45, muscle: 0.55, sport: 0.65, hyper: 0.78 }[user.car] || 0.45;
  const win = rng() < carBonus;
  const payout = win ? 3500 : 0;
  if (win) economy.addMoney(user, payout);
  economy.addSkillXp(user, 'gta', win ? 16 : 8);
  if (win) economy.addXP(user, 12);
  user.stats.races = (user.stats.races || 0) + 1;
  if (win) user.stats.raceWins = (user.stats.raceWins || 0) + 1;
  return { win, payout, car: user.car };
}

function dragRace(user, opts = {}) {
  return doRace(user, DRAG_RACE, opts);
}

function driftRace(user, opts = {}) {
  return doRace(user, DRIFT_RACE, opts);
}

function doRace(user, raceType, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  if (!user.car) throw new Error("You need a car to race — see !garage / !buycar.");
  economy.spendEnergy(user, 15, opts);
  economy.spendMoney(user, raceType.entry, 'the race entry fee');
  const carBonus = raceType.carBonus[user.car] || 0.45;
  const win = rng() < carBonus;
  const payout = win ? raceType.payout : 0;
  if (win) economy.addMoney(user, payout);
  economy.addSkillXp(user, 'gta', win ? 16 : 8);
  if (win) economy.addXP(user, 12);
  user.stats.races = (user.stats.races || 0) + 1;
  if (win) user.stats.raceWins = (user.stats.raceWins || 0) + 1;
  return { win, payout, entry: raceType.entry, car: user.car };
}

function bribe(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  if (isJailed(user, now)) {
    economy.spendMoney(user, 5000, 'the bribe');
    user.jailUntil = 0;
    user.wanted = 0;
    return { freedFromJail: true, cost: 5000 };
  }
  if ((user.wanted || 0) > 0) {
    const cost = user.wanted * 3000;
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

function sellCar(user) {
  if (!user.car) throw new Error("You don't own a car to sell — buy one with !buycar.");
  const car = CARS[user.car];
  const payout = Math.floor(car.price * 0.5);
  economy.addMoney(user, payout);
  const sold = user.car;
  user.car = null;
  return { sold, payout, label: car.label, money: user.money };
}

function buyArmor(user, type) {
  const a = ARMOR[String(type || '').toLowerCase()];
  if (!a) throw new Error(`Unknown armor "${type}". For sale: ${Object.keys(ARMOR).join(', ')}.`);
  if (user.armor) throw new Error(`You already have ${user.armor} armor equipped. Sell it first or replace it.`);
  economy.spendMoney(user, a.price, `the ${a.label}`);
  user.armor = String(type).toLowerCase();
  return { type: user.armor, price: a.price, money: user.money };
}

function criminalRecord(user) {
  return {
    wanted: user.wanted || 0,
    jailed: user.jailUntil && user.jailUntil > Date.now(),
    crimes: user.stats.crimes || 0,
    heists: user.stats.heists || 0,
    gtaJobs: user.stats.gtaJobs || 0,
    jailedCount: user.stats.jailed || 0,
    races: user.stats.races || 0,
    raceWins: user.stats.raceWins || 0,
  };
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

/* ---------------- Multiplayer heist (up to 10 players, shared payout) ---------------- */
const HEIST_ENTRY = 2000;
const HEIST_MAX_PLAYERS = 10;
const HEIST_START_DELAY_MS = 10000;

function createHeist(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  economy.spendEnergy(user, 15, opts);
  economy.spendMoney(user, HEIST_ENTRY, 'multiplayer heist entry fee');
  user.stats.heists = (user.stats.heists || 0) + 1;
  return {
    entry: HEIST_ENTRY,
    maxPlayers: HEIST_MAX_PLAYERS,
    startAt: now + HEIST_START_DELAY_MS,
    participants: [{ id: user.id, name: user.name }],
  };
}

function joinMultiHeist(user, heist, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  assertFree(user, now);
  if (heist.participants.length >= HEIST_MAX_PLAYERS) {
    throw new Error(`Heist is full — ${HEIST_MAX_PLAYERS} players max.`);
  }
  if (heist.participants.some((p) => p.id === user.id)) {
    throw new Error('You already joined this heist.');
  }
  economy.spendEnergy(user, 10, opts);
  economy.spendMoney(user, HEIST_ENTRY, 'multiplayer heist entry fee');
  heist.participants.push({ id: user.id, name: user.name });
  user.stats.heists = (user.stats.heists || 0) + 1;
  return { participants: heist.participants.length, money: user.money };
}

function resolveMultiHeist(heist, getUser, opts = {}) {
  const rng = opts.rng || Math.random;
  const now = opts.now != null ? opts.now : Date.now();

  // Base success chance scales with crew size (more people = better odds, up to a cap)
  const baseChance = 0.35;
  const sizeBonus = Math.min(0.35, (heist.participants.length - 1) * 0.04);
  const successChance = Math.min(0.85, baseChance + sizeBonus);

  const totalPot = HEIST_ENTRY * heist.participants.length;
  const cut = Math.floor(totalPot / heist.participants.length);

  const results = heist.participants.map((p) => {
    const u = getUser(p.id, p.name);
    if (!u) return { id: p.id, name: p.name, paid: 0, jailed: false, jailMs: 0, error: 'user not found' };
    assertFree(u, now);
    return { id: u.id, name: u.name, user: u };
  });

  if (rng() < successChance) {
    // Success: split the pot evenly among participants
    for (const r of results) {
      if (r.user) {
        economy.addMoney(r.user, cut);
        economy.addSkillXp(r.user, 'gta', 15);
        economy.addXP(r.user, 10);
      }
    }
    return {
      success: true,
      totalPot,
      cut,
      participants: heist.participants.length,
      jailMs: 0,
      results: results.filter((r) => r.user),
    };
  }

  // Failure: everyone loses entry fee (already spent), 30% go to jail
  const jailedCount = Math.ceil(heist.participants.length * 0.3);
  const shuffled = [...results].sort(() => rng() - 0.5);
  let jailedSoFar = 0;
  for (const r of results) {
    if (r.user) {
      if (jailedSoFar < jailedCount) {
        const jailMs = sendToJail(r.user, opts, 2);
        r.user.wanted = Math.min(5, (r.user.wanted || 0) + 1);
        r.user.stats.jailed = (r.user.stats.jailed || 0) + 1;
        r.jailed = true;
        r.jailMs = jailMs;
        jailedSoFar += 1;
      } else {
        r.jailed = false;
        r.jailMs = 0;
        r.user.wanted = Math.min(5, (r.user.wanted || 0) + 1);
      }
    }
  }
  return {
    success: false,
    totalPot: 0,
    cut: 0,
    participants: heist.participants.length,
    jailMs: 0,
    jailedCount,
    results: results.filter((r) => r.user),
  };
}

module.exports = {
  JOBS, CARS, WEAPONS, ARMOR,
  isJailed, assertFree, weaponBonus, weaponAtk, armorDef, crimeChance,
  doJob, crime, heist, race, dragRace, driftRace, bribe, buyCar, buyWeapon, buyArmor, sellCar, garageStatus, criminalRecord,
  HEIST_ENTRY, HEIST_MAX_PLAYERS, HEIST_START_DELAY_MS,
  createHeist, joinMultiHeist, resolveMultiHeist,
};
