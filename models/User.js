'use strict';

const mongoose = require('mongoose');

const MAX_MONEY = Number.MAX_SAFE_INTEGER;

const moneyField = {
  type: Number,
  default: 0,
  min: 0,
  max: MAX_MONEY,
  validate: {
    validator: Number.isSafeInteger,
    message: 'money must be a safe integer',
  },
};

const userSchema = new mongoose.Schema({
  // WhatsApp participant/LID identifier. One profile per player, never per chat.
  userId: { type: String, required: true, unique: true, index: true },
  name: { type: String, default: '', trim: true, maxlength: 120 },

  level: { type: Number, default: 1, min: 1 },
  xp: { type: Number, default: 0, min: 0 },
  prestige: { type: Number, default: 0, min: 0 },

  // Integer minor units: 100 minor = 1 K-Cash. Never use floats for money.
  wallet: moneyField,
  bank: moneyField,

  timers: {
    dailyClaim: { type: Date, default: null },
    weeklyClaim: { type: Date, default: null },
    monthlyClaim: { type: Date, default: null },
    bankInterest: { type: Date, default: null },
  },

  // Stage 2 leaves gameplay counters empty; later services add their own
  // subdocuments without duplicating the player identity or wallet.
  stats: {
    commands: { type: Number, default: 0, min: 0 },
    rewards: { type: Number, default: 0, min: 0 },
  },
}, { timestamps: true });

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
