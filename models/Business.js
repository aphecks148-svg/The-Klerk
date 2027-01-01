'use strict';

const mongoose = require('mongoose');

/**
 * One owned Business Empire asset per player and business type. Level 1-50 is
 * the upgrade ceiling. Income is derived from the catalog at the current level;
 * this document stores ownership, cumulative investment, and the last collection
 * time. Business assets are never inventory rows or Marketplace products.
 */
const businessSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  assetId: { type: String, required: true, index: true, lowercase: true, trim: true },
  level: { type: Number, required: true, min: 1, max: 50, default: 1 },
  investedMinor: { type: Number, required: true, min: 0 },
  lastCollectedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true });

businessSchema.index({ userId: 1, assetId: 1 }, { unique: true });
businessSchema.index({ userId: 1, level: -1 });

module.exports = mongoose.models.Business || mongoose.model('Business', businessSchema);