'use strict';

const mongoose = require('mongoose');

/**
 * Per-player, per-resource last-gathered timestamp used to enforce the nature
 * cooldown. One document per player/resource pair.
 */
const natureStateSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  resourceId: { type: String, required: true, index: true, lowercase: true, trim: true },
  lastGatheredAt: { type: Date, required: true, default: Date.now },
}, { timestamps: true });

natureStateSchema.index({ userId: 1, resourceId: 1 }, { unique: true });

module.exports = mongoose.models.NatureState || mongoose.model('NatureState', natureStateSchema);