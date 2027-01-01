'use strict';

const mongoose = require('mongoose');

/**
 * One document per player/period/reward. The MongoDB _id is the idempotency
 * key, so a daily/weekly/monthly claim cannot be paid twice even under retries.
 */
const rewardClaimSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  userId: { type: String, required: true, index: true },
  period: { type: String, required: true, enum: ['daily', 'weekly', 'monthly'] },
  periodKey: { type: String, required: true },
  amountMinor: { type: Number, required: true, min: 1 },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.RewardClaim || mongoose.model('RewardClaim', rewardClaimSchema);
