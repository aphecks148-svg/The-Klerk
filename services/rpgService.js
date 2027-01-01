'use strict';

const User = require('../models/User');
const inventoryService = require('./inventoryService');
const { runActivity } = require('../core/gameplayEngine');
const { xpProgress, levelFromXp } = require('../core/rpgMath');
const { debitWithinSession, creditWithinSession } = require('./economyService');

const BOOST_XP = 2_500;
const PRESTIGE_MIN_LEVEL = 10;
const PRESTIGE_COST_RATE = 0.05;
const PRESTIGE_BONUS_RATE = 0.25;
const MIN_PRESTIGE_COST_MINOR = 100_000_000; // 1m K-Cash
const MAX_PRESTIGE_COST_MINOR = 100_000_000_000; // 1b K-Cash

class RpgError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RpgError';
    this.code = code;
  }
}

async function stats(userId) {
  const user = await User.findOne({ userId }).lean();
  if (!user) throw new RpgError('USER_NOT_FOUND', `Unknown player: ${userId}`);
  const inventory = await inventoryService.getInventory(userId);
  const progress = xpProgress(user.xp);
  return {
    user,
    inventoryValueMinor: inventory.totalValueMinor,
    inventoryValue: inventory.totalValue,
    itemTypes: inventory.items.length,
    netWorth: user.wallet + user.bank + inventory.totalValueMinor,
    progress,
  };
}

async function progress(userId) {
  const user = await User.findOne({ userId }).lean();
  if (!user) throw new RpgError('USER_NOT_FOUND', `Unknown player: ${userId}`);
  const derived = xpProgress(user.xp);
  return {
    userId,
    level: derived.level,
    storedLevel: user.level,
    xp: user.xp,
    progress: derived.progress,
    needed: derived.needed,
    percent: derived.percent,
    prestige: user.prestige,
  };
}

async function ranking(limit = 10) {
  const safeLimit = Math.min(25, Math.max(1, Number.isInteger(limit) ? limit : 10));
  const candidates = await User.find({})
    .select({ userId: 1, name: 1, level: 1, xp: 1, prestige: 1, wallet: 1, bank: 1 })
    .sort({ xp: -1 })
    .limit(250)
    .lean();

  return candidates
    .map((user) => {
      const derived = xpProgress(user.xp);
      return {
        userId: user.userId,
        name: user.name,
        level: derived.level,
        xp: user.xp,
        prestige: user.prestige,
        wallet: user.wallet,
        bank: user.bank,
        total: user.wallet + user.bank,
      };
    })
    .sort((a, b) =>
      b.level - a.level
      || b.xp - a.xp
      || b.prestige - a.prestige
      || b.total - a.total
      || a.userId.localeCompare(b.userId))
    .slice(0, safeLimit);
}

async function useBoost(userId, idempotencyKey) {
  return runActivity({
    userId,
    activity: 'rpg.boost',
    idempotencyKey,
    roll: () => ({ xpGain: BOOST_XP }),
    apply: async (session, doc) => {
      await inventoryService.removeItemWithinSession(userId, 'xp_boost', 1, session);
      const user = await User.findOne({ userId }).session(session);
      if (!user) throw new RpgError('USER_NOT_FOUND', `Unknown player: ${userId}`);
      const newXp = user.xp + doc.result.xpGain;
      const { level } = levelFromXp(newXp);
      const updated = await User.findOneAndUpdate(
        { _id: user._id },
        { $set: { xp: newXp, level } },
        { new: true, session },
      );
      return {
        xpGain: doc.result.xpGain,
        xp: updated.xp,
        level: updated.level,
        itemRemoved: 1,
      };
    },
  });
}

async function prestige(userId, idempotencyKey) {
  const user = await User.findOne({ userId }).lean();
  if (!user) throw new RpgError('USER_NOT_FOUND', `Unknown player: ${userId}`);

  const inventoryValueMinor = await inventoryService.getInventoryValue(userId);
  const netWorth = user.wallet + user.bank + inventoryValueMinor;
  const currentLevel = levelFromXp(user.xp).level;
  if (currentLevel < PRESTIGE_MIN_LEVEL && user.prestige < 1) {
    throw new RpgError(
      'NOT_READY',
      `Reach level ${PRESTIGE_MIN_LEVEL} (or prestige once) before rebirthing.`,
    );
  }

  const costMinor = Math.min(
    MAX_PRESTIGE_COST_MINOR,
    Math.max(MIN_PRESTIGE_COST_MINOR, Math.floor(netWorth * PRESTIGE_COST_RATE)),
  );
  const bonusMinor = Math.floor(costMinor * PRESTIGE_BONUS_RATE);

  return runActivity({
    userId,
    activity: 'rpg.prestige',
    idempotencyKey,
    roll: () => ({
      costMinor,
      bonusMinor,
      currentPrestige: user.prestige,
      netWorth,
    }),
    apply: async (session, doc) => {
      const result = doc.result;
      const fresh = await User.findOne({ userId }).session(session);
      if (!fresh) throw new RpgError('USER_NOT_FOUND', `Unknown player: ${userId}`);
      if (fresh.wallet < result.costMinor) {
        throw new RpgError('INSUFFICIENT_FUNDS', 'You need the prestige cost in your wallet.');
      }

      const debited = await debitWithinSession(userId, result.costMinor, session, {
        action: 'rpg.prestige',
        idempotencyKey: `${idempotencyKey}:cost`,
        metadata: { newPrestige: result.currentPrestige + 1 },
      });

      const updated = await User.findOneAndUpdate(
        { _id: fresh._id },
        { $set: { level: 1, xp: 0, prestige: result.currentPrestige + 1 } },
        { new: true, session },
      );

      const credited = await creditWithinSession(userId, result.bonusMinor, session, {
        action: 'rpg.prestige.bonus',
        idempotencyKey: `${idempotencyKey}:bonus`,
        metadata: { prestige: updated.prestige },
      });

      return {
        costMinor: result.costMinor,
        bonusMinor: result.bonusMinor,
        newPrestige: updated.prestige,
        level: updated.level,
        xp: updated.xp,
        balanceAfter: credited.balanceAfter,
        debitedBalance: debited.balanceAfter,
      };
    },
  });
}

module.exports = {
  RpgError,
  BOOST_XP,
  PRESTIGE_MIN_LEVEL,
  PRESTIGE_COST_RATE,
  PRESTIGE_BONUS_RATE,
  MIN_PRESTIGE_COST_MINOR,
  MAX_PRESTIGE_COST_MINOR,
  stats,
  progress,
  ranking,
  useBoost,
  prestige,
};