'use strict';

const mongoose = require('mongoose');

/**
 * Append-only record of one settled income interval for a business or property.
 * The _id embeds the owning player, asset, and the last-collected timestamp it
 * was calculated from, so a repeated settlement for the same interval cannot
 * create a second claim. `ownerType` keeps one ledger for both asset types.
 */
const incomeClaimSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  ownerType: { type: String, required: true, enum: ['business', 'property'] },
  userId: { type: String, required: true, index: true },
  assetId: { type: String, required: true, index: true, lowercase: true, trim: true },
  startEpochMs: { type: Number, required: true },
  endEpochMs: { type: Number, required: true },
  hours: { type: Number, required: true, min: 0 },
  ratePerHourMinor: { type: Number, required: true, min: 0 },
  incomeMinor: { type: Number, required: true, min: 0 },
  balanceAfterMinor: { type: Number, required: true, min: 0 },
  createdAt: { type: Date, default: Date.now },
});

incomeClaimSchema.index({ userId: 1, assetId: 1, startEpochMs: -1 });
incomeClaimSchema.index({ ownerType: 1, endEpochMs: -1 });

module.exports = mongoose.models.IncomeClaim || mongoose.model('IncomeClaim', incomeClaimSchema);