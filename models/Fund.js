'use strict';

const mongoose = require('mongoose');

/**
 * Singleton community fund. Donations move from a player's wallet to this
 * shared pool; the pool is not spendable through the Central Marketplace.
 */
const fundSchema = new mongoose.Schema({
  _id: { type: String, default: 'community' },
  totalMinor: { type: Number, default: 0, min: 0 },
  donorCount: { type: Number, default: 0, min: 0 },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.Fund || mongoose.model('Fund', fundSchema);