'use strict';

const mongoose = require('mongoose');

/**
 * One document per successful checkout. The document _id is the caller's
 * idempotency key, so retries and concurrent duplicates cannot charge twice.
 * balanceAfterMinor makes the receipt self-contained without a second read.
 */
const purchaseSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    buyerId: { type: String, required: true, index: true },
    productId: { type: String, required: true, index: true },
    itemId: { type: String, required: true, index: true },
    qty: { type: Number, required: true, min: 1 },
    grantQty: { type: Number, required: true, min: 1 },
    unitPriceMinor: { type: Number, required: true, min: 0 },
    totalMinor: { type: Number, required: true, min: 0 },
    balanceAfterMinor: { type: Number, required: true, min: 0 },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

purchaseSchema.index({ buyerId: 1, createdAt: -1 });
purchaseSchema.index({ productId: 1, createdAt: -1 });

module.exports = mongoose.models.Purchase || mongoose.model('Purchase', purchaseSchema);