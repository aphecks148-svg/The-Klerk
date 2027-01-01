'use strict';

const mongoose = require('mongoose');

/**
 * Append-only record of one accepted gameplay activity (gather, drive, race,
 * casino spin, media generation, friendship). The unique
 * (userId, activity, idempotencyKey) index guarantees one roll and one reward
 * per message/action, even under concurrent retries. The stored result is the
 * single source of truth returned to duplicate requests.
 */
const activitySchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  activity: { type: String, required: true, index: true, lowercase: true, trim: true },
  idempotencyKey: { type: String, required: true, trim: true },
  result: { type: mongoose.Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now },
}, { timestamps: true });

activitySchema.index({ userId: 1, activity: 1, idempotencyKey: 1 }, { unique: true });
activitySchema.index({ userId: 1, activity: 1, createdAt: -1 });

module.exports = mongoose.models.Activity || mongoose.model('Activity', activitySchema);