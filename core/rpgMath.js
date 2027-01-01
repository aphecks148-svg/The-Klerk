'use strict';

/**
 * Progression math. `User.xp` is treated as total XP; level is derived so a
 * boosted or prestige-reset value cannot leave the stored level stale.
 */
const MAX_LEVEL = 1000;

function xpForNextLevel(level) {
  if (!Number.isInteger(level) || level < 1) throw new Error('level must be a positive integer');
  return 1000 * level * level;
}

function totalXpForLevel(level) {
  let total = 0;
  for (let current = 1; current < level; current += 1) total += xpForNextLevel(current);
  return total;
}

function levelFromXp(totalXp) {
  let remaining = Number.isFinite(totalXp) && totalXp > 0 ? totalXp : 0;
  let level = 1;
  while (level < MAX_LEVEL && remaining >= xpForNextLevel(level)) {
    remaining -= xpForNextLevel(level);
    level += 1;
  }
  return { level, progress: remaining, needed: xpForNextLevel(level) };
}

function xpProgress(totalXp) {
  const { level, progress, needed } = levelFromXp(totalXp);
  return {
    level,
    progress,
    needed,
    percent: needed === 0 ? 0 : Math.min(100, Math.floor((progress / needed) * 100)),
  };
}

module.exports = { MAX_LEVEL, xpForNextLevel, totalXpForLevel, levelFromXp, xpProgress };