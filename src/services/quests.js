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

module.exports = {
  QUEST_POOL, DAILY_COUNT, BONUS_MONEY, BONUS_GEMS,
  pickDaily, ensureBoard, bump, boardStatus, claim, claimBonus,
};
