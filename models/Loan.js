'use strict';

const mongoose = require('mongoose');

/**
 * A player loan. At most one active loan per player is enforced by a partial
 * unique index. The outstanding balance includes principal + interest; repaying
 * the outstanding balance closes the loan.
 */
const loanSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  principalMinor: { type: Number, required: true, min: 0 },
  interestMinor: { type: Number, required: true, min: 0 },
  outstandingMinor: { type: Number, required: true, min: 0 },
  active: { type: Boolean, default: true, index: true },
  createdAt: { type: Date, default: Date.now },
  repaidAt: { type: Date, default: null },
});

loanSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);

module.exports = mongoose.models.Loan || mongoose.model('Loan', loanSchema);