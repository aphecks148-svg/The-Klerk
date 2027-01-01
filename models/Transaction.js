'use strict';

const mongoose = require('mongoose');

/**
 * Append-only ledger. Every money movement writes one or more rows.
 * `amount` is signed: credit positive, debit negative.
 * The unique (userId, idempotencyKey) index is the duplicate-purchase/claim
 * guard at the database level.
 */
const transactionSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  kind: {
    type: String,
    required: true,
    enum: ['credit', 'debit', 'transfer', 'claim', 'adjustment'],
  },
  action: { type: String, required: true, trim: true },
  amount: { type: Number, required: true },
  balanceAfter: { type: Number, required: true },
  balanceField: { type: String, default: 'wallet', enum: ['wallet', 'bank'] },
  counterparty: { type: String, default: null },
  idempotencyKey: { type: String, required: true, trim: true },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

transactionSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
transactionSchema.index({ userId: 1, createdAt: -1 });
transactionSchema.index({ action: 1, createdAt: -1 });

module.exports = mongoose.models.Transaction || mongoose.model('Transaction', transactionSchema);
