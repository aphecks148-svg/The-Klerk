'use strict';

const RANKS = Object.freeze({
  player: 0,
  moderator: 1,
  admin: 2,
  owner: 3,
});

class PermissionError extends Error {
  constructor(required, role) {
    super(`Requires ${required} permission (you have ${role}).`);
    this.name = 'PermissionError';
    this.code = 'FORBIDDEN';
    this.required = required;
    this.role = role;
  }
}

function rankOf(role) {
  return Object.prototype.hasOwnProperty.call(RANKS, role) ? RANKS[role] : -1;
}

function canAccess(role, required) {
  return rankOf(role) >= rankOf(required);
}

function ensurePermission(role, required) {
  if (!canAccess(role, required)) throw new PermissionError(required, role);
  return true;
}

function resolveRole({
  userId,
  ownerIds = new Set(),
  adminIds = new Set(),
  moderatorIds = new Set(),
} = {}) {
  if (userId && ownerIds.has(userId)) return 'owner';
  if (userId && adminIds.has(userId)) return 'admin';
  if (userId && moderatorIds.has(userId)) return 'moderator';
  return 'player';
}

function idSet(value) {
  if (value instanceof Set) return new Set(value);
  if (Array.isArray(value)) return new Set(value.filter((item) => typeof item === 'string' && item.trim() !== ''));
  if (typeof value === 'string') {
    return new Set(value.split(',').map((item) => item.trim()).filter(Boolean));
  }
  return new Set();
}

module.exports = {
  RANKS,
  PermissionError,
  rankOf,
  canAccess,
  ensurePermission,
  resolveRole,
  idSet,
};