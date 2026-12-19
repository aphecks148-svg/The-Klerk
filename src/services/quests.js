'use strict';
const economy = require('./economy');
const items = require('./items');

/**
 * Daily quests: every player gets the same-shaped board — 3 quests picked
 * deterministically from the pool by (date, user id), so the board is
 * stable all day and different players see different sets. Progress is fed
 * by `bump()` from the services factory wrappers (one call per action:
 * gather, harvest, work, crime, battle, gamble...). Claiming pays money/xp
 * through the shared economy; finishing all 3 pays a bonus chest.
 * Old saves have no user.quests — ensureBoard creates it lazily.
 */
const QUEST_POOL = [
  { id: 'gather3', label: 'Gather loot 3 times (hunt, fish or mine)', metric: 'gather', target: 3, rewardMoney: 4000, rewardXp: 25 },
  { id: 'fish2', label: 'Catch 2 fish', metric: 'fish', target: 2, rewardMoney: 3000, rewardXp: 20 },
  { id: 'hunt2', label: 'Hunt 2 times', metric: 'hunt', target: 2, rewardMoney: 3000, rewardXp: 20 },
  { id: 'mine2', label: 'Mine 2 times', metric: 'mine', target: 2, rewardMoney: 3500, rewardXp: 20 },
  { id: 'plant2', label: 'Plant 2 crops', metric: 'plant', target: 2, rewardMoney: 1500, rewardXp: 10 },
  { id: 'harvest2', label: 'Harvest 2 plots', metric: 'harvest', target: 2, rewardMoney: 2500, rewardXp: 15, rewardItem: { item: 'herb', qty: 1 } },
  { id: 'work3', label: 'Do 3 work shifts (!work)', metric: 'work', target: 3, rewardMoney: 3500, rewardXp: 20 },
  { id: 'crime1', label: 'Pull off 1 successful crime', metric: 'crime', target: 1, rewardMoney: 5000, rewardXp: 25 },
  { id: 'earn1k', label: 'Earn $1,000 (work, jobs, crime, heists, selling)', metric: 'earn', target: 10000, rewardMoney: 3000, rewardXp: 20 },
  { id: 'battle2', label: 'Fight 2 RPG battles', metric: 'battle', target: 2, rewardMoney: 4000, rewardXp: 25 },
  { id: 'gamble3', label: 'Play 3 casino games', metric: 'gamble', target: 3, rewardMoney: 2500, rewardXp: 10 },
  { id: 'train2', label: 'Train your pet 2 times', metric: 'train', target: 2, rewardMoney: 2500, rewardXp: 15 },
  { id: 'feed1', label: 'Feed your pet', metric: 'feed', target: 1, rewardMoney: 1500, rewardXp: 10 },
  { id: 'daily1', label: 'Claim your daily reward', metric: 'daily', target: 1, rewardMoney: 2000, rewardXp: 10 },
  { id: 'boss1', label: "Beat today's RPG boss", metric: 'boss', target: 1, rewardMoney: 10000, rewardXp: 50, rewardGems: 1 },
  { id: 'ai2', label: 'Ask the AI 2 questions', metric: 'aiUse', target: 2, rewardMoney: 2000, rewardXp: 10 },
];
const DAILY_COUNT = 3;
const BONUS_MONEY = 7500;
const BONUS_GEMS = 1;

/* Deterministic daily pick: FNV-1a hash of "date|uid" -> mulberry32. */
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickDaily(userId, dateStr) {
  const rng = seededRng(hashSeed(`${dateStr}|${userId}`));
  const pool = [...QUEST_POOL];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, DAILY_COUNT).map((q) => ({ ...q, progress: 0, claimed: false }));
}

function ensureBoard(user, now = Date.now()) {
  const today = economy.dayString(now);
  if (!user.quests || user.quests.date !== today) {
    user.quests = { date: today, active: pickDaily(user.id, today), bonusClaimed: false };
  }
  if (!Array.isArray(user.quests.active)) user.quests.active = pickDaily(user.id, today);
  return user.quests;
}

/** Feed progress into today's board. Called by the services factory. */
function bump(user, metric, amount = 1, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureBoard(user, now);
  const n = Math.max(0, Math.floor(amount || 0));
  if (!n) return board;
  for (const q of board.active) {
    if (q.metric === metric && !q.claimed) {
      q.progress = Math.min(q.target, q.progress + n);
    }
  }
  return board;
}

function boardStatus(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureBoard(user, now);
  const quests = board.active.map((q, i) => ({
    index: i + 1,
    id: q.id,
    label: q.label,
    metric: q.metric,
    target: q.target,
    progress: q.progress,
    done: q.progress >= q.target,
    claimed: !!q.claimed,
    rewardMoney: q.rewardMoney || 0,
    rewardXp: q.rewardXp || 0,
    rewardGems: q.rewardGems || 0,
    rewardItem: q.rewardItem || null,
  }));
  return {
    date: board.date,
    quests,
    allClaimed: quests.every((q) => q.claimed),
    bonusClaimed: !!board.bonusClaimed,
    bonusMoney: BONUS_MONEY,
    bonusGems: BONUS_GEMS,
  };
}

function resolveQuest(board, ref) {
  const r = String(ref || '').trim().toLowerCase();
  if (!r) throw new Error('Which quest? Use its number (1-3) from !quests.');
  const byIndex = Number(r);
  if (Number.isInteger(byIndex) && byIndex >= 1 && byIndex <= board.active.length) {
    return board.active[byIndex - 1];
  }
  const found = board.active.find((q) => q.id === r || q.label.toLowerCase().includes(r));
  if (!found) throw new Error(`No quest "${ref}" on today's board — see !quests.`);
  return found;
}

function claim(user, ref, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureBoard(user, now);
  const q = resolveQuest(board, ref);
  if (q.claimed) throw new Error(`"${q.label}" already claimed today.`);
  if (q.progress < q.target) {
    throw new Error(`Quest not complete yet: ${q.label} (${q.progress}/${q.target}).`);
  }
  q.claimed = true;
  if (q.rewardMoney) economy.addMoney(user, q.rewardMoney);
  let levelsGained = 0;
  if (q.rewardXp) levelsGained = economy.addXP(user, q.rewardXp).gained;
  if (q.rewardGems) user.gems = (user.gems || 0) + q.rewardGems;
  let rewardItemName = null;
  if (q.rewardItem) {
    items.addItem(user, q.rewardItem.item, q.rewardItem.qty);
    rewardItemName = items.nameOf(q.rewardItem.item);
  }
  user.stats.questsClaimed = (user.stats.questsClaimed || 0) + 1;
  return {
    quest: { id: q.id, label: q.label },
    rewardMoney: q.rewardMoney || 0,
    rewardXp: q.rewardXp || 0,
    rewardGems: q.rewardGems || 0,
    rewardItemName,
    levelsGained,
    money: user.money,
  };
}

function claimBonus(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureBoard(user, now);
  if (board.bonusClaimed) throw new Error("Today's quest bonus already claimed — fresh board tomorrow!");
  if (!board.active.every((q) => q.claimed)) {
    const left = board.active.filter((q) => !q.claimed).length;
    throw new Error(`Finish all ${DAILY_COUNT} quests first (${left} left) — claim each with !claim <number>.`);
  }
  board.bonusClaimed = true;
  economy.addMoney(user, BONUS_MONEY);
  user.gems = (user.gems || 0) + BONUS_GEMS;
  const xp = economy.addXP(user, 40);
  user.stats.questBonuses = (user.stats.questBonuses || 0) + 1;
  return { rewardMoney: BONUS_MONEY, rewardGems: BONUS_GEMS, rewardXp: 40, levelsGained: xp.gained, money: user.money };
}

/* ---------------- Weekly quests ---------------- */

const WEEKLY_POOL = [
  { id: 'weekly_gather10', label: 'Gather loot 10 times this week', metric: 'gather', target: 10, rewardMoney: 15000, rewardXp: 75 },
  { id: 'weekly_fish5', label: 'Catch 5 fish this week', metric: 'fish', target: 5, rewardMoney: 12000, rewardXp: 60 },
  { id: 'weekly_hunt5', label: 'Hunt 5 times this week', metric: 'hunt', target: 5, rewardMoney: 12000, rewardXp: 60 },
  { id: 'weekly_mine5', label: 'Mine 5 times this week', metric: 'mine', target: 5, rewardMoney: 14000, rewardXp: 60 },
  { id: 'weekly_work10', label: 'Do 10 work shifts this week', metric: 'work', target: 10, rewardMoney: 15000, rewardXp: 75 },
  { id: 'weekly_crime3', label: 'Pull off 3 successful crimes this week', metric: 'crime', target: 3, rewardMoney: 18000, rewardXp: 90 },
  { id: 'weekly_earn5k', label: 'Earn $5,000 this week', metric: 'earn', target: 50000, rewardMoney: 15000, rewardXp: 75 },
  { id: 'weekly_battle5', label: 'Fight 5 RPG battles this week', metric: 'battle', target: 5, rewardMoney: 16000, rewardXp: 90 },
  { id: 'weekly_gamble10', label: 'Play 10 casino games this week', metric: 'gamble', target: 10, rewardMoney: 10000, rewardXp: 40 },
  { id: 'weekly_train5', label: 'Train your pet 5 times this week', metric: 'train', target: 5, rewardMoney: 10000, rewardXp: 50 },
  { id: 'weekly_feed7', label: 'Feed your pet 7 times this week', metric: 'feed', target: 7, rewardMoney: 8000, rewardXp: 40 },
  { id: 'weekly_daily7', label: 'Claim daily reward 7 days in a row', metric: 'daily', target: 7, rewardMoney: 14000, rewardXp: 70 },
  { id: 'weekly_boss3', label: 'Beat 3 RPG bosses this week', metric: 'boss', target: 3, rewardMoney: 30000, rewardXp: 150, rewardGems: 2 },
  { id: 'weekly_ai7', label: 'Ask the AI 7 questions this week', metric: 'aiUse', target: 7, rewardMoney: 8000, rewardXp: 40 },
];
const WEEKLY_COUNT = 3;
const WEEKLY_BONUS_MONEY = 25000;
const WEEKLY_BONUS_GEMS = 2;

/* ---------------- Monthly quests ---------------- */

const MONTHLY_POOL = [
  { id: 'monthly_gather50', label: 'Gather loot 50 times this month', metric: 'gather', target: 50, rewardMoney: 75000, rewardXp: 300 },
  { id: 'monthly_fish25', label: 'Catch 25 fish this month', metric: 'fish', target: 25, rewardMoney: 60000, rewardXp: 250 },
  { id: 'monthly_hunt25', label: 'Hunt 25 times this month', metric: 'hunt', target: 25, rewardMoney: 60000, rewardXp: 250 },
  { id: 'monthly_mine25', label: 'Mine 25 times this month', metric: 'mine', target: 25, rewardMoney: 70000, rewardXp: 250 },
  { id: 'monthly_work50', label: 'Do 50 work shifts this month', metric: 'work', target: 50, rewardMoney: 75000, rewardXp: 300 },
  { id: 'monthly_crime15', label: 'Pull off 15 successful crimes this month', metric: 'crime', target: 15, rewardMoney: 90000, rewardXp: 400 },
  { id: 'monthly_earn25k', label: 'Earn $25,000 this month', metric: 'earn', target: 250000, rewardMoney: 75000, rewardXp: 300 },
  { id: 'monthly_battle25', label: 'Fight 25 RPG battles this month', metric: 'battle', target: 25, rewardMoney: 80000, rewardXp: 400 },
  { id: 'monthly_gamble50', label: 'Play 50 casino games this month', metric: 'gamble', target: 50, rewardMoney: 50000, rewardXp: 200 },
  { id: 'monthly_train25', label: 'Train your pet 25 times this month', metric: 'train', target: 25, rewardMoney: 50000, rewardXp: 250 },
  { id: 'monthly_feed30', label: 'Feed your pet 30 times this month', metric: 'feed', target: 30, rewardMoney: 40000, rewardXp: 200 },
  { id: 'monthly_daily30', label: 'Claim daily reward 30 days in a row', metric: 'daily', target: 30, rewardMoney: 70000, rewardXp: 300 },
  { id: 'monthly_boss15', label: 'Beat 15 RPG bosses this month', metric: 'boss', target: 15, rewardMoney: 150000, rewardXp: 750, rewardGems: 5 },
  { id: 'monthly_ai30', label: 'Ask the AI 30 questions this month', metric: 'aiUse', target: 30, rewardMoney: 40000, rewardXp: 200 },
];
const MONTHLY_COUNT = 3;
const MONTHLY_BONUS_MONEY = 100000;
const MONTHLY_BONUS_GEMS = 5;

/* Generic deterministic pick from any pool. */
function pickForPool(pool, count, userId, dateStr) {
  const rng = seededRng(hashSeed(`${dateStr}|${userId}`));
  const p = [...pool];
  for (let i = p.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  return p.slice(0, count).map((q) => ({ ...q, progress: 0, claimed: false }));
}

/* Ensure a weekly quest board exists for this user (resets each UTC week). */
function ensureWeekly(user, now = Date.now()) {
  const week = economy.weekString(now);
  if (!user.quests) user.quests = {};
  if (!user.quests.weekly || user.quests.weekly.date !== week) {
    user.quests.weekly = { date: week, active: pickForPool(WEEKLY_POOL, WEEKLY_COUNT, user.id, week), bonusClaimed: false };
  }
  if (!Array.isArray(user.quests.weekly.active)) {
    user.quests.weekly.active = pickForPool(WEEKLY_POOL, WEEKLY_COUNT, user.id, week);
  }
  return user.quests.weekly;
}

/* Ensure a monthly quest board exists for this user (resets each UTC month). */
function ensureMonthly(user, now = Date.now()) {
  const month = economy.monthString(now);
  if (!user.quests) user.quests = {};
  if (!user.quests.monthly || user.quests.monthly.date !== month) {
    user.quests.monthly = { date: month, active: pickForPool(MONTHLY_POOL, MONTHLY_COUNT, user.id, month), bonusClaimed: false };
  }
  if (!Array.isArray(user.quests.monthly.active)) {
    user.quests.monthly.active = pickForPool(MONTHLY_POOL, MONTHLY_COUNT, user.id, month);
  }
  return user.quests.monthly;
}

/* Feed progress into this week's board. */
function bumpWeekly(user, metric, amount = 1, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureWeekly(user, now);
  const n = Math.max(0, Math.floor(amount || 0));
  if (!n) return board;
  for (const q of board.active) {
    if (q.metric === metric && !q.claimed) {
      q.progress = Math.min(q.target, q.progress + n);
    }
  }
  return board;
}

/* Feed progress into this month's board. */
function bumpMonthly(user, metric, amount = 1, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureMonthly(user, now);
  const n = Math.max(0, Math.floor(amount || 0));
  if (!n) return board;
  for (const q of board.active) {
    if (q.metric === metric && !q.claimed) {
      q.progress = Math.min(q.target, q.progress + n);
    }
  }
  return board;
}

/* Weekly board status. */
function boardStatusWeekly(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureWeekly(user, now);
  const quests = board.active.map((q, i) => ({
    index: i + 1,
    id: q.id,
    label: q.label,
    metric: q.metric,
    target: q.target,
    progress: q.progress,
    done: q.progress >= q.target,
    claimed: !!q.claimed,
    rewardMoney: q.rewardMoney || 0,
    rewardXp: q.rewardXp || 0,
    rewardGems: q.rewardGems || 0,
    rewardItem: q.rewardItem || null,
  }));
  return {
    period: 'weekly',
    date: board.date,
    quests,
    allClaimed: quests.every((q) => q.claimed),
    bonusClaimed: !!board.bonusClaimed,
    bonusMoney: WEEKLY_BONUS_MONEY,
    bonusGems: WEEKLY_BONUS_GEMS,
  };
}

/* Monthly board status. */
function boardStatusMonthly(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureMonthly(user, now);
  const quests = board.active.map((q, i) => ({
    index: i + 1,
    id: q.id,
    label: q.label,
    metric: q.metric,
    target: q.target,
    progress: q.progress,
    done: q.progress >= q.target,
    claimed: !!q.claimed,
    rewardMoney: q.rewardMoney || 0,
    rewardXp: q.rewardXp || 0,
    rewardGems: q.rewardGems || 0,
    rewardItem: q.rewardItem || null,
  }));
  return {
    period: 'monthly',
    date: board.date,
    quests,
    allClaimed: quests.every((q) => q.claimed),
    bonusClaimed: !!board.bonusClaimed,
    bonusMoney: MONTHLY_BONUS_MONEY,
    bonusGems: MONTHLY_BONUS_GEMS,
  };
}

/* Claim a completed weekly quest reward. */
function claimWeekly(user, ref, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureWeekly(user, now);
  const q = resolveQuest(board, ref);
  if (q.claimed) throw new Error(`"${q.label}" already claimed this week.`);
  if (q.progress < q.target) {
    throw new Error(`Quest not complete yet: ${q.label} (${q.progress}/${q.target}).`);
  }
  q.claimed = true;
  if (q.rewardMoney) economy.addMoney(user, q.rewardMoney);
  let levelsGained = 0;
  if (q.rewardXp) levelsGained = economy.addXP(user, q.rewardXp).gained;
  if (q.rewardGems) user.gems = (user.gems || 0) + q.rewardGems;
  let rewardItemName = null;
  if (q.rewardItem) {
    items.addItem(user, q.rewardItem.item, q.rewardItem.qty);
    rewardItemName = items.nameOf(q.rewardItem.item);
  }
  user.stats.questsClaimed = (user.stats.questsClaimed || 0) + 1;
  return {
    quest: { id: q.id, label: q.label },
    rewardMoney: q.rewardMoney || 0,
    rewardXp: q.rewardXp || 0,
    rewardGems: q.rewardGems || 0,
    rewardItemName,
    levelsGained,
    money: user.money,
  };
}

/* Claim a completed monthly quest reward. */
function claimMonthly(user, ref, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureMonthly(user, now);
  const q = resolveQuest(board, ref);
  if (q.claimed) throw new Error(`"${q.label}" already claimed this month.`);
  if (q.progress < q.target) {
    throw new Error(`Quest not complete yet: ${q.label} (${q.progress}/${q.target}).`);
  }
  q.claimed = true;
  if (q.rewardMoney) economy.addMoney(user, q.rewardMoney);
  let levelsGained = 0;
  if (q.rewardXp) levelsGained = economy.addXP(user, q.rewardXp).gained;
  if (q.rewardGems) user.gems = (user.gems || 0) + q.rewardGems;
  let rewardItemName = null;
  if (q.rewardItem) {
    items.addItem(user, q.rewardItem.item, q.rewardItem.qty);
    rewardItemName = items.nameOf(q.rewardItem.item);
  }
  user.stats.questsClaimed = (user.stats.questsClaimed || 0) + 1;
  return {
    quest: { id: q.id, label: q.label },
    rewardMoney: q.rewardMoney || 0,
    rewardXp: q.rewardXp || 0,
    rewardGems: q.rewardGems || 0,
    rewardItemName,
    levelsGained,
    money: user.money,
  };
}

/* Claim this week's all-3-quests bonus chest. */
function claimBonusWeekly(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureWeekly(user, now);
  if (board.bonusClaimed) throw new Error("This week's quest bonus already claimed — fresh board next week!");
  if (!board.active.every((q) => q.claimed)) {
    const left = board.active.filter((q) => !q.claimed).length;
    throw new Error(`Finish all ${WEEKLY_COUNT} weekly quests first (${left} left) — claim each with !weeklyclaim <number>.`);
  }
  board.bonusClaimed = true;
  economy.addMoney(user, WEEKLY_BONUS_MONEY);
  user.gems = (user.gems || 0) + WEEKLY_BONUS_GEMS;
  const xp = economy.addXP(user, 100);
  user.stats.questBonuses = (user.stats.questBonuses || 0) + 1;
  return { rewardMoney: WEEKLY_BONUS_MONEY, rewardGems: WEEKLY_BONUS_GEMS, rewardXp: 100, levelsGained: xp.gained, money: user.money };
}

/* Claim this month's all-3-quests bonus chest. */
function claimBonusMonthly(user, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const board = ensureMonthly(user, now);
  if (board.bonusClaimed) throw new Error("This month's quest bonus already claimed — fresh board next month!");
  if (!board.active.every((q) => q.claimed)) {
    const left = board.active.filter((q) => !q.claimed).length;
    throw new Error(`Finish all ${MONTHLY_COUNT} monthly quests first (${left} left) — claim each with !monthlyclaim <number>.`);
  }
  board.bonusClaimed = true;
  economy.addMoney(user, MONTHLY_BONUS_MONEY);
  user.gems = (user.gems || 0) + MONTHLY_BONUS_GEMS;
  const xp = economy.addXP(user, 400);
  user.stats.questBonuses = (user.stats.questBonuses || 0) + 1;
  return { rewardMoney: MONTHLY_BONUS_MONEY, rewardGems: MONTHLY_BONUS_GEMS, rewardXp: 400, levelsGained: xp.gained, money: user.money };
}

module.exports = {
  QUEST_POOL, DAILY_COUNT, BONUS_MONEY, BONUS_GEMS,
  WEEKLY_POOL, WEEKLY_COUNT, WEEKLY_BONUS_MONEY, WEEKLY_BONUS_GEMS,
  MONTHLY_POOL, MONTHLY_COUNT, MONTHLY_BONUS_MONEY, MONTHLY_BONUS_GEMS,
  pickDaily, pickForPool,
  ensureBoard, ensureWeekly, ensureMonthly,
  bump, bumpWeekly, bumpMonthly,
  boardStatus, boardStatusWeekly, boardStatusMonthly,
  claim, claimWeekly, claimMonthly,
  claimBonus, claimBonusWeekly, claimBonusMonthly,
};
