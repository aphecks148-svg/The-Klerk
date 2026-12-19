'use strict';

/**
 * The shared core every system plugs into: wallet, bank, gems, XP/levels,
 * energy, HP. Farming sells crops into it, GTA jobs pay into it, pets and
 * battles spend energy from it. Balance knobs live in DEFAULT_TUNING
 * (overridable from config.js).
 */
const DEFAULT_TUNING = {
  dailyReward: 10000,
  dailyStreakBonus: 1000,
  starterMoney: 5000,
  energyMax: 100,
  energyRegenPerMin: 2,
  bankInterestRate: 0.02,
  jailMinutes: 5,
};

const JOBS = [
  { name: 'food delivery rider', min: 600, max: 1800 },
  { name: 'market stall helper', min: 800, max: 2200 },
  { name: 'repair apprentice', min: 1000, max: 2600 },
  { name: 'street performer', min: 400, max: 3000 },
  { name: 'warehouse loader', min: 1200, max: 2400 },
];

function tuning(opts = {}) { return { ...DEFAULT_TUNING, ...(opts.tuning || {}) }; }
function nowOf(opts = {}) { return opts.now != null ? opts.now : Date.now(); }
function rngOf(opts = {}) { return opts.rng || Math.random; }
function randInt(rng, min, max) { return min + Math.floor(rng() * (max - min + 1)); }

function assertPositiveInt(v, label = 'Amount') {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} must be a whole number above 0.`);
  return n;
}

/* ---------------- levels ---------------- */
// Cumulative xp thresholds: L1=0, L2=100, L3=400, L4=900, ...
function xpThreshold(level) { return 100 * (level - 1) * (level - 1); }
function levelFromXp(xp) {
  let level = 1;
  while (xp >= xpThreshold(level + 1)) level += 1;
  return level;
}
function maxHp(user) { return 80 + (user.level || 1) * 25; }
function ensureHp(user) {
  if (user.hp == null) user.hp = maxHp(user);
  user.hp = Math.max(0, Math.min(user.hp, maxHp(user)));
  return user.hp;
}

/** Add xp; returns how many levels were gained. */
function addXP(user, amount) {
  const before = user.level || 1;
  user.xp = (user.xp || 0) + Math.max(0, Math.floor(amount || 0));
  user.level = levelFromXp(user.xp);
  if (user.hp != null) user.hp = Math.min(user.hp + (user.level - before) * 25, maxHp(user));
  return { gained: user.level - before, level: user.level, xp: user.xp };
}

/** Skill xp uses a gentler curve: level = floor(sqrt(xp/50)) + 1 */
function skillLevel(xp) { return Math.floor(Math.sqrt(Math.max(0, xp || 0) / 50)) + 1; }
function addSkillXp(user, skill, amount) {
  if (!user.skills) user.skills = {};
  const before = skillLevel(user.skills[skill] || 0);
  user.skills[skill] = (user.skills[skill] || 0) + Math.max(0, Math.floor(amount || 0));
  const level = skillLevel(user.skills[skill]);
  return { skill, level, gained: level - before, xp: user.skills[skill] };
}

/* ---------------- money ---------------- */
function addMoney(user, amount) {
  const n = assertPositiveInt(amount);
  user.money = (user.money || 0) + n;
  return user.money;
}

/** The one door money leaves through. Throws instead of ever going negative. */
function spendMoney(user, amount, label = 'That') {
  const n = assertPositiveInt(amount);
  if ((user.money || 0) < n) {
    throw new Error(`Not enough cash — you have $${(user.money || 0).toLocaleString('en-US')}, need $${n.toLocaleString('en-US')} for ${label}.`);
  }
  user.money -= n;
  return user.money;
}

function transfer(from, to, amount) {
  const n = assertPositiveInt(amount);
  if (from === to) throw new Error("You can't pay yourself.");
  spendMoney(from, n, 'the gift');
  addMoney(to, n);
  return n;
}

function deposit(user, amount) {
  const n = assertPositiveInt(amount);
  if ((user.money || 0) < n) throw new Error(`Not enough cash on hand — wallet $${(user.money || 0).toLocaleString('en-US')}.`);
  user.money -= n;
  user.bank = (user.bank || 0) + n;
  return { deposited: n, bank: user.bank };
}

function withdraw(user, amount) {
  const n = assertPositiveInt(amount);
  if ((user.bank || 0) < n) throw new Error(`Not enough in the bank — bank $${(user.bank || 0).toLocaleString('en-US')}.`);
  user.bank -= n;
  user.money = (user.money || 0) + n;
  return { withdrawn: n, money: user.money };
}

/* ---------------- energy / hp regen ---------------- */
function regen(user, opts = {}) {
  const t = tuning(opts);
  const now = nowOf(opts);
  const elapsedMin = Math.max(0, (now - (user.energyUpdatedAt || now)) / 60000);
  if (elapsedMin <= 0) return user;
  user.energy = Math.min(t.energyMax, (user.energy || 0) + elapsedMin * t.energyRegenPerMin);
  if (user.hp != null) user.hp = Math.min(maxHp(user), user.hp + elapsedMin * 2);
  user.energyUpdatedAt = now;
  return user;
}

function spendEnergy(user, amount, opts = {}) {
  const t = tuning(opts);
  regen(user, opts);
  const n = assertPositiveInt(amount, 'Energy cost');
  if ((user.energy || 0) < n) {
    throw new Error(`Not enough energy (${Math.floor(user.energy || 0)}/${t.energyMax}). It regens ${t.energyRegenPerMin}/min — rest a bit.`);
  }
  user.energy -= n;
  return user.energy;
}

/* ---------------- daily + work ---------------- */
function dayString(ms) { return new Date(ms).toISOString().slice(0, 10); }
function weekString(ms) {
  // Pure UTC math (Sunday-start weeks) — the old version mixed local
  // setDate/setHours with toISOString, shifting the label by timezone.
  const d = new Date(ms);
  const epochDay = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000);
  const dow = ((epochDay % 7) + 4) % 7; // 1970-01-01 was a Thursday; 0=Sunday
  const sunday = new Date((epochDay - dow) * 86400000);
  return sunday.toISOString().slice(0, 10);
}
function monthString(ms) { return new Date(ms).toISOString().slice(0, 7); } // "2026-12"

function daily(user, opts = {}) {
  const t = tuning(opts);
  const now = nowOf(opts);
  const today = dayString(now);
  if (user.lastDailyDate === today) {
    throw new Error("You already claimed today's daily reward — come back tomorrow!");
  }
  const yesterday = dayString(now - 86400000);
  user.dailyStreak = user.lastDailyDate === yesterday ? (user.dailyStreak || 0) + 1 : 1;
  user.lastDailyDate = today;
  const interest = Math.floor((user.bank || 0) * t.bankInterestRate);
  const reward = t.dailyReward + Math.min(user.dailyStreak - 1, 7) * t.dailyStreakBonus;
  // Interest is credited ONCE, to the bank (it previously also landed in
  // the wallet — free double interest every !daily).
  user.money = (user.money || 0) + reward;
  user.bank = (user.bank || 0) + interest;
  // Debt service: interest accrues daily; overdue debt costs more and the
  // bank can be seized to cover it. (Loans previously had no teeth at all.)
  let debtInterest = 0;
  let seized = 0;
  if ((user.debt || 0) > 0) {
    const overdue = user.debtUntil && now > user.debtUntil;
    debtInterest = Math.ceil(user.debt * (overdue ? 0.05 : 0.02));
    user.debt += debtInterest;
    if (overdue && (user.bank || 0) > 0) {
      seized = Math.min(user.bank, user.debt);
      user.bank -= seized;
      user.debt -= seized;
      if (user.debt <= 0) { user.debt = 0; user.debtUntil = 0; }
    }
  }
  addXP(user, 10);
  return {
    reward, interest, streak: user.dailyStreak, money: user.money, bank: user.bank,
    debtInterest, seized, debt: user.debt || 0,
  };
}

function weekly(user, opts = {}) {
  const now = nowOf(opts);
  const thisWeek = weekString(now);
  if (user.lastWeekly === thisWeek) {
    throw new Error("You already claimed this week's weekly reward — come back next week!");
  }
  const prevWeek = weekString(now - 7 * 86400000);
  const streak = user.lastWeekly === prevWeek ? (user.weeklyStreak || 0) + 1 : 1;
  user.weeklyStreak = streak;
  const base = 50000;
  const reward = base + Math.min(streak - 1, 4) * 5000;
  user.lastWeekly = thisWeek;
  user.money = (user.money || 0) + reward;
  addXP(user, 25);
  return { reward, streak, money: user.money };
}

function monthly(user, opts = {}) {
  const now = nowOf(opts);
  const thisMonth = monthString(now);
  if (user.lastMonthly === thisMonth) {
    throw new Error("You already claimed this month's monthly reward — come back next month!");
  }
  const reward = 200000;
  user.lastMonthly = thisMonth;
  user.money = (user.money || 0) + reward;
  addXP(user, 100);
  return { reward, money: user.money };
}

function beg(user, opts = {}) {
  const rng = rngOf(opts);
  spendEnergy(user, 2, opts);
  const lucky = rng() < 0.5;
  if (!lucky) {
    addXP(user, 2);
    return { success: false, money: (user.money || 0), xpGained: 2 };
  }
  const amount = randInt(rng, 50, 500);
  addMoney(user, amount);
  addXP(user, 2);
  return { success: true, amount, money: user.money, xpGained: 2 };
}

const JACKPOT = { cost: 1000, chance: 0.02, payout: 25000 }; // EV $500 < $1000
function jackpot(user, opts = {}) {
  const rng = rngOf(opts);
  spendMoney(user, JACKPOT.cost, 'jackpot ticket');
  const win = rng() < JACKPOT.chance;
  const payout = win ? JACKPOT.payout : 0;
  if (payout) addMoney(user, payout);
  user.stats.jackpots = (user.stats.jackpots || 0) + 1;
  if (win) user.stats.jackpotWins = (user.stats.jackpotWins || 0) + 1;
  addXP(user, 1);
  return { win, cost: JACKPOT.cost, payout, money: user.money };
}

// Gambling tables (probabilities as cumulative thresholds). Every table's
// expected payout is BELOW its ticket price — the house always wins.
const LOTTERY = {
  cost: 500,
  tiers: [
    { below: 0.001, mult: 200, label: 'MEGA WIN' },
    { below: 0.01, mult: 20, label: 'Big win' },
    { below: 0.05, mult: 4, label: 'You won' },
    { below: 0.15, mult: 1.5, label: 'Small win' },
  ],
}; // EV = 10 + 9 + 8 + 7.5 = $34.50 < $50
function lottery(user, opts = {}) {
  const rng = rngOf(opts);
  spendMoney(user, LOTTERY.cost, 'lottery ticket');
  const roll = rng();
  let payout = 0;
  let label = 'No win';
  for (const t of LOTTERY.tiers) {
    if (roll < t.below) { payout = Math.floor(LOTTERY.cost * t.mult); label = t.label; break; }
  }
  if (payout) addMoney(user, payout);
  user.stats.lotteries = (user.stats.lotteries || 0) + 1;
  if (payout > LOTTERY.cost) user.stats.gambleWins = (user.stats.gambleWins || 0) + 1;
  if (payout > (user.stats.lotteryBiggestWin || 0)) user.stats.lotteryBiggestWin = payout;
  user.stats.lotteryTotalWon = (user.stats.lotteryTotalWon || 0) + payout;
  return { cost: LOTTERY.cost, payout, label, win: payout > 0, money: user.money };
}

const SCRATCH = {
  cost: 200,
  tiers: [
    { below: 0.01, mult: 25, label: 'JACKPOT SCRATCH' },
    { below: 0.04, mult: 6, label: 'Scratch win' },
    { below: 0.12, mult: 2, label: 'You scratched' },
    { below: 0.30, mult: 1, label: 'Broke even' },
  ],
}; // EV = 5 + 3.6 + 3.2 + 3.6 = $15.40 < $20
function scratch(user, opts = {}) {
  const rng = rngOf(opts);
  spendMoney(user, SCRATCH.cost, 'scratch card');
  const roll = rng();
  let payout = 0;
  let label = 'No win';
  for (const t of SCRATCH.tiers) {
    if (roll < t.below) { payout = SCRATCH.cost * t.mult; label = t.label; break; }
  }
  if (payout) addMoney(user, payout);
  user.stats.scratchCards = (user.stats.scratchCards || 0) + 1;
  if (payout > SCRATCH.cost) user.stats.gambleWins = (user.stats.gambleWins || 0) + 1;
  return { cost: SCRATCH.cost, payout, label, win: payout > 0, money: user.money };
}

const TREASURE = { energy: 25 };
function treasure(user, opts = {}) {
  const rng = rngOf(opts);
  spendEnergy(user, TREASURE.energy, opts);
  const roll = rng();
  let amount = 0;
  let kind = 'empty';
  if (roll < 0.10) { amount = 5000; kind = 'chest'; }
  else if (roll < 0.30) { amount = 1000; kind = 'coins'; }
  else if (roll < 0.60) { kind = 'rock'; }
  if (amount) addMoney(user, amount);
  addXP(user, 5);
  user.stats.treasures = (user.stats.treasures || 0) + 1;
  return { kind, amount, energyLeft: Math.floor(user.energy || 0), money: user.money };
}

/* ---------------- gems <-> cash exchange ---------------- */
const GEM_SELL_PRICE = 20000; // cash per gem when you sell gems
const GEM_BUY_PRICE = 25000;  // cash per gem when you buy gems (spread = sink)
function sellGems(user, qty) {
  const n = assertPositiveInt(qty, 'Gems');
  if ((user.gems || 0) < n) throw new Error(`You only have ${user.gems || 0} gem(s).`);
  user.gems -= n;
  const total = n * GEM_SELL_PRICE;
  addMoney(user, total);
  return { gems: n, total, money: user.money, gemsLeft: user.gems };
}
function buyGems(user, qty) {
  const n = assertPositiveInt(qty, 'Gems');
  const cost = n * GEM_BUY_PRICE;
  spendMoney(user, cost, `${n} gem(s)`);
  user.gems = (user.gems || 0) + n;
  return { gems: n, cost, money: user.money, gemsTotal: user.gems };
}

/* ---------------- coins (premium currency) ---------------- */
const COIN_BUY_RATE = 100;   // $100 per coin when buying with cash
const COIN_SELL_RATE = 50;   // $50 per coin when selling for cash (spread = sink)

function addCoins(user, amount) {
  const n = assertPositiveInt(amount, 'Coins');
  user.coins = (user.coins || 0) + n;
  return user.coins;
}

function spendCoins(user, amount, label = 'That') {
  const n = assertPositiveInt(amount, 'Coins');
  if ((user.coins || 0) < n) {
    throw new Error(`Not enough coins — you have ${user.coins || 0} coins, need ${n} for ${label}.`);
  }
  user.coins -= n;
  return user.coins;
}

function buyCoins(user, qty) {
  const n = assertPositiveInt(qty, 'Coins');
  const cost = n * COIN_BUY_RATE;
  spendMoney(user, cost, `${n} coin(s)`);
  user.coins = (user.coins || 0) + n;
  return { coins: n, cost, money: user.money, coinsTotal: user.coins };
}

function sellCoins(user, qty) {
  const n = assertPositiveInt(qty, 'Coins');
  if ((user.coins || 0) < n) throw new Error(`You only have ${user.coins || 0} coin(s).`);
  const total = n * COIN_SELL_RATE;
  user.coins -= n;
  addMoney(user, total);
  return { coins: n, total, money: user.money, coinsLeft: user.coins };
}

/* ---------------- pickpocket (PvP wallet crime) ---------------- */
const PICKPOCKET = { energy: 10, chance: 0.55, maxStealPct: 0.10, maxSteal: 20000, minVictimCash: 500, fine: 1500, shieldMinutes: 30 };
function pickpocket(user, victim, opts = {}) {
  const rng = rngOf(opts);
  const now = nowOf(opts);
  const t = tuning(opts);
  if (!victim || victim === user || String(victim.id) === String(user.id)) {
    throw new Error("Pickpocket a tagged/replied user (not yourself).");
  }
  if ((victim.money || 0) < PICKPOCKET.minVictimCash) {
    throw new Error(`${victim.name} is carrying less than $${PICKPOCKET.minVictimCash} — not worth the risk.`);
  }
  if ((victim.pickShieldUntil || 0) > now) {
    throw new Error(`${victim.name} is alert after being robbed recently — try someone else.`);
  }
  spendEnergy(user, PICKPOCKET.energy, opts);
  const success = rng() < PICKPOCKET.chance;
  if (success) {
    const stolen = Math.min(Math.floor((victim.money || 0) * PICKPOCKET.maxStealPct), PICKPOCKET.maxSteal);
    victim.money -= stolen;
    addMoney(user, stolen);
    victim.pickShieldUntil = now + PICKPOCKET.shieldMinutes * 60000;
    user.stats.pickpockets = (user.stats.pickpockets || 0) + 1;
    addXP(user, 4);
    return { success, stolen, victimName: victim.name, fine: 0, jailedMs: 0, money: user.money };
  }
  // Caught: 50% slip away, 50% pay a fine to the victim and cool off in jail.
  user.stats.caughtPickpocket = (user.stats.caughtPickpocket || 0) + 1;
  if (rng() < 0.5) {
    return { success, stolen: 0, victimName: victim.name, fine: 0, jailedMs: 0, money: user.money };
  }
  const fine = Math.min(PICKPOCKET.fine, user.money || 0);
  if (fine > 0) { user.money -= fine; victim.money = (victim.money || 0) + fine; }
  const jailMs = Math.max(1, Math.floor(t.jailMinutes / 2)) * 60000;
  user.jailUntil = now + jailMs;
  user.wanted = Math.min(5, (user.wanted || 0) + 1);
  victim.pickShieldUntil = now + PICKPOCKET.shieldMinutes * 60000;
  return { success, stolen: 0, victimName: victim.name, fine, jailedMs: jailMs, money: user.money };
}

function loan(user, amount, opts = {}) {
  const n = assertPositiveInt(amount);
  if ((user.debt || 0) > 0) {
    throw new Error(`You already have a debt of $${(user.debt || 0).toLocaleString('en-US')}. Pay it back first with !loanpay.`);
  }
  if (n > 100000) throw new Error('Maximum loan is $100,000.');
  user.debt = n;
  user.debtUntil = nowOf(opts) + 7 * 86400000; // 7 days to repay
  addMoney(user, n);
  return { amount: n, debt: user.debt, money: user.money };
}

function loanpay(user, amount, opts = {}) {
  const n = assertPositiveInt(amount);
  if ((user.debt || 0) <= 0) {
    throw new Error("You don't have any debt to pay.");
  }
  const payable = Math.min(n, user.debt || 0);
  spendMoney(user, payable, 'loan repayment');
  user.debt -= payable;
  if (user.debt <= 0) {
    user.debt = 0;
    user.debtUntil = 0;
  }
  return { paid: payable, remaining: user.debt, money: user.money };
}

/** If a loan is overdue, add a 10% late fee and push the due date back 7 days. */
function applyOverdueInterest(user, opts = {}) {
  const now = nowOf(opts);
  const debt = user.debt || 0;
  if (debt > 0 && user.debtUntil && now > user.debtUntil) {
    const fee = Math.ceil(debt * 0.10);
    user.debt = debt + fee;
    user.debtUntil = now + 7 * 86400000;
    return { fee, debt: user.debt, overdue: true };
  }
  return { fee: 0, debt, overdue: false };
}

function work(user, opts = {}) {
  const rng = rngOf(opts);
  spendEnergy(user, 8, opts);
  const job = JOBS[Math.floor(rng() * JOBS.length) % JOBS.length];
  const pay = randInt(rng, job.min, job.max) + (user.level || 1) * 50;
  addMoney(user, pay);
  const xp = addXP(user, 12);
  user.stats.worked = (user.stats.worked || 0) + 1;
  return { job: job.name, pay, xpGained: 12, levelsGained: xp.gained, money: user.money };
}

module.exports = {
  DEFAULT_TUNING, JOBS, randInt,
  xpThreshold, levelFromXp, maxHp, ensureHp, addXP, skillLevel, addSkillXp,
  addMoney, spendMoney, transfer, deposit, withdraw,
  regen, spendEnergy, daily, weekly, monthly, beg, jackpot, loan, loanpay,
  work, assertPositiveInt, dayString, applyOverdueInterest,
  lottery, scratch, treasure, sellGems, buyGems, pickpocket,
  addCoins, spendCoins, buyCoins, sellCoins,
  JACKPOT, LOTTERY, SCRATCH, TREASURE, GEM_SELL_PRICE, GEM_BUY_PRICE, PICKPOCKET,
  COIN_BUY_RATE, COIN_SELL_RATE,
};
