'use strict';

const User = require('../models/User');

const MAX_NAME_LENGTH = 120;

function normalizeName(name) {
  if (name === undefined || name === null) return '';
  if (typeof name !== 'string') throw new TypeError('name must be a string');
  return name.trim().slice(0, MAX_NAME_LENGTH);
}

/**
 * Return the player document, creating the profile on first contact.
 * The profile is keyed by WhatsApp participant ID, never by chat/chat ID.
 * Existing names and balances are never overwritten by later calls.
 */
async function ensurePlayer(userId, name = '') {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new Error('userId must be a non-empty string');
  }
  const cleanName = normalizeName(name);

  return User.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId, name: cleanName } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
}

async function getProfile(userId) {
  const user = await User.findOne({ userId }).lean();
  if (!user) return null;
  return { ...user, total: user.wallet + user.bank };
}

module.exports = { ensurePlayer, getProfile, MAX_NAME_LENGTH };