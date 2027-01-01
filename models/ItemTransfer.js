'use strict';

const mongoose = require('mongoose');

/**
 * Append-only record of a player-to-player item transfer. The document _id is
 * the caller's idempotency key, so a retried or concurrent transfer cannot move
 * the same units twice.
 */
const itemTransferSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    fromUserId: { type: String, required: true, index: true },
    toUserId: { type: String, required: true, index: true },
    itemId: { type: String, required: true, index: true },
    qty: { type: Number, required: true, min: 1 },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

itemTransferSchema.index({ fromUserId: 1, createdAt: -1 });
itemTransferSchema.index({ toUserId: 1, createdAt: -1 });

module.exports = mongoose.models.ItemTransfer || mongoose.model('ItemTransfer', itemTransferSchema);