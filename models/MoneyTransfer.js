'use strict';

const mongoose = require('mongoose');

/**
 * Append-only record of a player-to-player money transfer. The document _id is
 * the caller's idempotency key, so retries and concurrent duplicates cannot
 * move the same wallet units twice.
 */
const moneyTransferSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    fromUserId: { type: String, required: true, index: true },
    toUserId: { type: String, required: true, index: true },
    amountMinor: { type: Number, required: true, min: 1 },
    fromBalanceAfter: { type: Number, required: true, min: 0 },
    toBalanceAfter: { type: Number, required: true, min: 0 },
    action: { type: String, default: 'transfer' },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

moneyTransferSchema.index({ fromUserId: 1, createdAt: -1 });
moneyTransferSchema.index({ toUserId: 1, createdAt: -1 });

module.exports = mongoose.models.MoneyTransfer || mongoose.model('MoneyTransfer', moneyTransferSchema);