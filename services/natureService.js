'use strict';

const NatureState = require('../models/NatureState');
const { getNatureResource, listNatureResources } = require('../data/natureCatalog');
const { Activity, rollWeighted, runActivity } = require('../core/gameplayEngine');
const { addItemWithinSession, getInventory } = require('./inventoryService');

class NatureError extends Error {
  constructor(code, message, retryAfterMs = 0) {
    super(message);
    this.name = 'NatureError';
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new NatureError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

function assertIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > 200) {
    throw new NatureError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
}

function normalizeNow(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) throw new NatureError('INVALID_TIME', 'now must be a valid date.');
  return date;
}

async function ownedResources(userId) {
  assertUserId(userId);
  const inventory = await getInventory(userId);
  return inventory.items
    .filter((entry) => Boolean(getNatureResource(entry.itemId)))
    .map((entry) => ({
      resourceId: entry.itemId,
      name: getNatureResource(entry.itemId).name,
      qty: entry.qty,
      value: entry.value,
    }));
}

async function gatherResource(userId, resourceId, idempotencyKey, now = new Date()) {
  assertUserId(userId);
  assertIdempotencyKey(idempotencyKey);
  const entry = getNatureResource(resourceId);
  if (!entry) throw new NatureError('INVALID_RESOURCE', `Unknown resource "${resourceId}".`);
  const when = normalizeNow(now);
  const activity = `gather.${entry.id}`;

  const priorActivity = await Activity.findOne({ userId, activity, idempotencyKey }).lean();
  if (priorActivity) return { ...priorActivity.result, ok: true, idempotent: true, activityId: String(priorActivity._id) };

  const state = await NatureState.findOne({ userId, resourceId: entry.id }).lean();
  if (state) {
    const elapsed = when.getTime() - new Date(state.lastGatheredAt).getTime();
    if (elapsed < entry.cooldownMs) {
      const retryAfterMs = entry.cooldownMs - elapsed;
      throw new NatureError(
        'COOLDOWN',
        `You gathered ${entry.name} recently. Try again in ${Math.max(1, Math.ceil(retryAfterMs / 60000))} minute(s).`,
        retryAfterMs,
      );
    }
  }

  return runActivity({
    userId,
    activity,
    idempotencyKey,
    roll: () => ({
      resourceId: entry.id,
      itemId: entry.itemId,
      qty: rollWeighted(
        Math.random,
        entry.yields.map((yieldEntry) => ({ weight: yieldEntry.weight, value: yieldEntry.qty })),
      ),
    }),
    apply: async (session, doc) => {
      const roll = doc.result;
      await addItemWithinSession(userId, roll.itemId, roll.qty, session);
      await NatureState.findOneAndUpdate(
        { userId, resourceId: entry.id },
        { $set: { lastGatheredAt: when } },
        { upsert: true, new: true, setDefaultsOnInsert: true, session },
      );
      return { gatheredAt: when.toISOString() };
    },
  });
}

module.exports = {
  NatureError,
  listNatureResources,
  ownedResources,
  gatherResource,
};