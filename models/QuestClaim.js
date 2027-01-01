'use strict';

const mongoose = require('mongoose');

/**
 * One claim record per player and quest. The unique (userId, questId) index
 * makes a second claim impossible even with a new idempotency key.
 */
const questClaimSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  questId: { type: String, required: true, index: true, lowercase: true, trim: true },
  rewardMinor: { type: Number, required: true, min: 0 },
  rewards: { type: mongoose.Schema.Types.Mixed, default: [] },
  consumed: { type: mongoose.Schema.Types.Mixed, default: [] },
  claimedAt: { type: Date, default: Date.now },
}, { timestamps: true });

questClaimSchema.index({ userId: 1, questId: 1 }, { unique: true });

module.exports = mongoose.models.QuestClaim || mongoose.model('QuestClaim', questClaimSchema);