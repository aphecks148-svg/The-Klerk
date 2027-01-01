'use strict';

const mongoose = require('mongoose');

/**
 * One owned Properties & Real Estate asset per player and property type. Level
 * 1-50 is the upgrade ceiling. Income is derived from the catalog at the current
 * level; this document stores ownership, cumulative investment, and the last
 * collection time. Property assets are never inventory rows or Marketplace
 * products.
 */
const propertySchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  assetId: { type: String, required: true, index: true, lowercase: true, trim: true },
  level: { type: Number, required: true, min: 1, max: 50, default: 1 },
  investedMinor: { type: Number, required: true, min: 0 },
  lastCollectedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true });

propertySchema.index({ userId: 1, assetId: 1 }, { unique: true });
propertySchema.index({ userId: 1, level: -1 });

module.exports = mongoose.models.Property || mongoose.model('Property', propertySchema);