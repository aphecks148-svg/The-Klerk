'use strict';

const SocialLink = require('../models/SocialLink');
const { runActivity } = require('../core/gameplayEngine');
const { transferItem } = require('./inventoryService');
const { getProfile } = require('./playerService');

class SocialError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SocialError';
    this.code = code;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new SocialError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new SocialError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
}

async function socialStats(userId) {
  assertUserId(userId);
  const asA = await SocialLink.countDocuments({ userA: userId });
  const asB = await SocialLink.countDocuments({ userB: userId });
  return { friends: asA + asB, links: asA + asB };
}

async function friend(userId, friendId, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  if (userId === friendId) throw new SocialError('SELF_FRIEND', 'You cannot friend yourself.');
  if (typeof friendId !== 'string' || friendId.trim() === '') {
    throw new SocialError('INVALID_USER', 'A valid player ID is required.');
  }

  const me = await getProfile(userId);
  const them = await getProfile(friendId);
  if (!me) throw new SocialError('USER_NOT_FOUND', `Unknown player: ${userId}`);
  if (!them) throw new SocialError('USER_NOT_FOUND', `Unknown player: ${friendId}`);

  const [a, b] = [userId, friendId].sort();
  return runActivity({
    userId,
    activity: 'friend',
    idempotencyKey,
    roll: () => ({ friendId, userA: a, userB: b }),
    apply: async (session, doc) => {
      const roll = doc.result;
      const existing = await SocialLink.findOne({ userA: roll.userA, userB: roll.userB }).session(session);
      if (existing) return { alreadyFriends: true, friendId: roll.friendId };
      try {
        await SocialLink.create([{ userA: roll.userA, userB: roll.userB }], { session });
      } catch (err) {
        if (err && err.code === 11000) return { alreadyFriends: true, friendId: roll.friendId };
        throw err;
      }
      return { alreadyFriends: false, friendId: roll.friendId };
    },
  });
}

async function gift(userId, toUserId, itemId, qty, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  if (userId === toUserId) throw new SocialError('SELF_GIFT', 'You cannot gift yourself an item.');
  const recipient = await getProfile(toUserId);
  if (!recipient) throw new SocialError('USER_NOT_FOUND', `Unknown player: ${toUserId}`);
  return transferItem(userId, toUserId, itemId, qty, {
    idempotencyKey,
    action: 'social.gift',
  });
}

async function removeFriend(userId, friendId, idempotencyKey) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  if (userId === friendId) throw new SocialError('SELF_FRIEND', 'You cannot remove yourself.');
  const [a, b] = [userId, friendId].sort();
  const doc = await SocialLink.findOneAndDelete({ userA: a, userB: b });
  return { removed: Boolean(doc), friendId };
}

module.exports = {
  removeFriend, SocialError, socialStats, friend, gift };