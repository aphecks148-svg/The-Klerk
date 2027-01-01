'use strict';

const Transaction = require('../models/Transaction');
const User = require('../models/User');
const Fund = require('../models/Fund');
const Loan = require('../models/Loan');
const inventoryService = require('./inventoryService');

const DEFAULT_LEDGER_LIMIT = 20;
const MAX_LEDGER_LIMIT = 50;

async function ledger(userId, limit = DEFAULT_LEDGER_LIMIT) {
  const safeLimit = Math.min(MAX_LEDGER_LIMIT, Math.max(1, Number.isInteger(limit) ? limit : DEFAULT_LEDGER_LIMIT));
  return Transaction.find({ userId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(safeLimit)
    .lean();
}

async function fundSummary() {
  const fund = await Fund.findById('community').lean();
  return {
    totalMinor: fund ? fund.totalMinor : 0,
    donorCount: fund ? fund.donorCount : 0,
  };
}

async function activeLoan(userId) {
  return Loan.findOne({ userId, active: true }).lean();
}

async function loanSummary(userId) {
  const active = await activeLoan(userId);
  const last = await Loan.findOne({ userId }).sort({ createdAt: -1 }).lean();
  return { active, last };
}

/** Top players by wallet + bank + catalog inventory value. */
async function netTop(limit = 10) {
  const safeLimit = Math.min(25, Math.max(1, Number.isInteger(limit) ? limit : 10));
  const candidates = await User.find({})
    .select({ userId: 1, name: 1, wallet: 1, bank: 1 })
    .limit(100)
    .lean();

  const rows = [];
  for (const user of candidates) {
    const inventoryValueMinor = await inventoryService.getInventoryValue(user.userId);
    rows.push({
      userId: user.userId,
      name: user.name,
      wallet: user.wallet,
      bank: user.bank,
      inventoryValueMinor,
      netWorth: user.wallet + user.bank + inventoryValueMinor,
    });
  }
  rows.sort((a, b) => b.netWorth - a.netWorth || b.wallet - a.wallet || a.userId.localeCompare(b.userId));
  return rows.slice(0, safeLimit);
}

module.exports = {
  DEFAULT_LEDGER_LIMIT,
  MAX_LEDGER_LIMIT,
  ledger,
  fundSummary,
  activeLoan,
  loanSummary,
  netTop,
};