'use strict';

const Activity = require('../models/Activity');
const { withTransaction } = require('./transactions');

const MAX_KEY_LENGTH = 200;

class GameplayError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GameplayError';
    this.code = code;
  }
}

function requireIdempotencyKey(key) {
  if (typeof key !== 'string' || key.trim().length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new GameplayError('INVALID_IDEMPOTENCY_KEY', 'A non-empty idempotency key (max 200 chars) is required.');
  }
  return key;
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new GameplayError('USER_NOT_FOUND', 'A valid player ID is required.');
  }
}

/**
 * One uniform 1-100 roll. Callers must compute this once per accepted activity;
 * runActivity stores the result so a retry never re-rolls.
 */
function rollD100(rng = Math.random) {
  if (typeof rng !== 'function') throw new TypeError('rng must be a function returning [0,1).');
  const value = rng();
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) {
    throw new GameplayError('INVALID_RNG', 'Random source must return a number in [0,1).');
  }
  return Math.floor(value * 100) + 1;
}

/**
 * Weighted table with exactly one roll. Entries are evaluated in order; the
 * last entry acts as the catch-all if floating-point rounding skips it.
 * Each entry: { weight: positive integer, value: any JSON-safe value }.
 */
function rollWeighted(rng, entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new GameplayError('INVALID_TABLE', 'A weighted table needs at least one entry.');
  }
  let total = 0;
  for (const entry of entries) {
    if (!entry || !Number.isInteger(entry.weight) || entry.weight <= 0) {
      throw new GameplayError('INVALID_TABLE', 'Every weighted entry needs a positive integer weight.');
    }
    total += entry.weight;
  }
  const roll = rollD100(rng);
  const scaled = Math.floor((roll / 100) * total);
  let accumulated = 0;
  for (const entry of entries) {
    accumulated += entry.weight;
    if (scaled < accumulated) return entry.value;
  }
  return entries[entries.length - 1].value;
}

/**
 * Run one activity exactly once per (userId, activity, idempotencyKey).
 *
 * `roll` is invoked at most once for the accepted activity. `apply(session,
 * record)` performs the reward/side effects in the same transaction that
 * writes the Activity document. A duplicate or concurrent duplicate returns
 * the stored result with idempotent: true and never re-rolls or re-pays.
 */
async function runActivity({ userId, activity, idempotencyKey, roll, apply }) {
  assertUserId(userId);
  requireIdempotencyKey(idempotencyKey);
  if (typeof activity !== 'string' || activity.trim() === '') {
    throw new GameplayError('INVALID_ACTIVITY', 'A non-empty activity name is required.');
  }
  if (typeof roll !== 'function') throw new TypeError('runActivity requires a roll function.');
  if (typeof apply !== 'function') throw new TypeError('runActivity requires an apply function.');

  const normalizedActivity = activity.trim().toLowerCase();
  const existing = await Activity.findOne({ userId, activity: normalizedActivity, idempotencyKey }).lean();
  if (existing) return { ...existing.result, ok: true, idempotent: true, activityId: String(existing._id) };

  const value = roll();
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new GameplayError('INVALID_ROLL_RESULT', 'The roll function must return a result object.');
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await withTransaction(async (session) => {
        const raced = await Activity.findOne({ userId, activity: normalizedActivity, idempotencyKey }).session(session);
        if (raced) return { ...raced.result, ok: true, idempotent: true, activityId: String(raced._id) };

        const [doc] = await Activity.create([{
          userId,
          activity: normalizedActivity,
          idempotencyKey,
          result: value,
        }], { session });

        const applied = await apply(session, doc);
        const finalResult = applied && typeof applied === 'object' && !Array.isArray(applied)
          ? { ...value, ...applied }
          : value;
        if (applied && typeof applied === 'object' && !Array.isArray(applied)) {
          await Activity.updateOne({ _id: doc._id }, { $set: { result: finalResult } }, { session });
        }
        return { ...finalResult, ok: true, idempotent: false, activityId: String(doc._id) };
      });
    } catch (err) {
      if (err && err.code === 11000) {
        const raced = await Activity.findOne({ userId, activity: normalizedActivity, idempotencyKey }).lean();
        if (raced) return { ...raced.result, ok: true, idempotent: true, activityId: String(raced._id) };
        await new Promise((resolve) => setTimeout(resolve, 25));
        continue;
      }
      throw err;
    }
  }

  throw new GameplayError('DUPLICATE_IN_PROGRESS', 'The activity is still being processed; retry shortly.');
}

module.exports = {
  GameplayError,
  Activity,
  rollD100,
  rollWeighted,
  runActivity,
  requireIdempotencyKey,
  assertUserId,
};