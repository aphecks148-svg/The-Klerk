'use strict';

const mongoose = require('mongoose');

/**
 * One owned pet per player and pet type. Level 1-25 is the hard ceiling; `xp`
 * is progress toward the next level. These are service-owned companions, not
 * InventoryItem rows or Marketplace products.
 */
const petSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  petId: { type: String, required: true, index: true, lowercase: true, trim: true },
  level: { type: Number, required: true, min: 1, max: 25, default: 1 },
  xp: { type: Number, required: true, min: 0, default: 0 },
  investedMinor: { type: Number, required: true, min: 0 },
  lastFedAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true });

petSchema.index({ userId: 1, petId: 1 }, { unique: true });
petSchema.index({ userId: 1, level: -1 });

module.exports = mongoose.models.Pet || mongoose.model('Pet', petSchema);