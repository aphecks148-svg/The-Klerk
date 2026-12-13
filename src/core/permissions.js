'use strict';
/** Permission levels, lowest to highest. Commands declare the level they need. */
const LEVEL = { all: 0, groupAdmin: 1, owner: 2 };
const LABEL = { 0: 'everyone', 1: 'group admins', 2: 'the bot owner' };

function rankOf({ senderID, ownerIds = [], isGroupAdmin = false } = {}) {
  if (senderID != null && ownerIds.map(String).includes(String(senderID))) return LEVEL.owner;
  return isGroupAdmin ? LEVEL.groupAdmin : LEVEL.all;
}

function requiredLevel(permission) {
  return LEVEL[permission] ?? LEVEL.all;
}

function can(required, rank) {
  return (rank ?? 0) >= requiredLevel(required);
}

module.exports = { LEVEL, LABEL, rankOf, requiredLevel, can };
