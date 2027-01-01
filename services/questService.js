'use strict';

const InventoryItem = require('../models/InventoryItem');
const QuestClaim = require('../models/QuestClaim');
const { getQuest, listQuests } = require('../data/questCatalog');
const { withTransaction } = require('../core/transactions');
const { addItemWithinSession, removeItemWithinSession } = require('./inventoryService');
const { creditWithinSession } = require('./economyService');
const { ensurePlayer } = require('./playerService');

class QuestError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'QuestError';
    this.code = code;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new QuestError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new QuestError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
}

async function questsForUser(userId) {
  assertUserId(userId);
  const claims = await QuestClaim.find({ userId }).lean();
  const claimed = new Map(claims.map((claim) => [claim.questId, claim]));
  return listQuests().map((quest) => ({
    ...quest,
    claimed: claimed.has(quest.id),
    claim: claimed.get(quest.id) || null,
  }));
}

async function claimQuest(userId, questId, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  const quest = getQuest(questId);
  if (!quest) throw new QuestError('INVALID_QUEST', `Unknown quest "${questId}".`);

  await ensurePlayer(userId, '');

  try {
    return await withTransaction(async (session) => {
      const existing = await QuestClaim.findOne({ userId, questId: quest.id }).session(session);
      if (existing) {
        return {
          ok: true,
          idempotent: true,
          alreadyClaimed: true,
          questId: quest.id,
          rewardMinor: existing.rewardMinor,
          claimedAt: existing.claimedAt,
        };
      }

      for (const requirement of quest.requires) {
        const doc = await InventoryItem.findOne({ userId, itemId: requirement.itemId }).session(session);
        if (!doc || doc.qty < requirement.qty) {
          throw new QuestError(
            'MISSING_REQUIREMENTS',
            `You need ${requirement.qty}x ${requirement.itemId} to complete ${quest.id}.`,
          );
        }
      }

      const consumed = [];
      for (const requirement of quest.requires) {
        const removed = await removeItemWithinSession(userId, requirement.itemId, requirement.qty, session);
        consumed.push({ itemId: requirement.itemId, qty: removed.removed });
      }

      const credit = await creditWithinSession(userId, quest.rewardMinor, session, {
        action: 'quest.claim',
        idempotencyKey: `${idempotencyKey}:wallet`,
        metadata: { questId: quest.id },
      });

      const rewardsGranted = [];
      for (const reward of quest.rewards) {
        const added = await addItemWithinSession(userId, reward.itemId, reward.qty, session);
        rewardsGranted.push({ itemId: reward.itemId, qty: added.qty });
      }

      const [claim] = await QuestClaim.create([{
        userId,
        questId: quest.id,
        rewardMinor: quest.rewardMinor,
        rewards: quest.rewards,
        consumed,
      }], { session });

      return {
        ok: true,
        idempotent: false,
        alreadyClaimed: false,
        questId: quest.id,
        rewardMinor: quest.rewardMinor,
        rewardsGranted,
        consumed,
        balanceAfterMinor: credit.balanceAfter,
        claimId: String(claim._id),
      };
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const existing = await QuestClaim.findOne({ userId, questId: quest.id }).lean();
      if (existing) {
        return {
          ok: true,
          idempotent: true,
          alreadyClaimed: true,
          questId: quest.id,
          rewardMinor: existing.rewardMinor,
          claimedAt: existing.claimedAt,
        };
      }
    }
    throw err;
  }
}

module.exports = { QuestError, questsForUser, claimQuest };