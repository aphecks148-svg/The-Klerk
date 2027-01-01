'use strict';

const mongoose = require('mongoose');

/** A player's saved Central Marketplace wishlist. */
const wishlistSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  productId: { type: String, required: true, trim: true, index: true },
  createdAt: { type: Date, default: Date.now },
});

wishlistSchema.index({ userId: 1, productId: 1 }, { unique: true });

module.exports = mongoose.models.Wishlist || mongoose.model('Wishlist', wishlistSchema);