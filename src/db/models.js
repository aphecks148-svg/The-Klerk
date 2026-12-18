'use strict';
/**
 * Mongoose schemas mirroring the JSON store shape (src/core/store.js).
 * Phase 2: when MONGO_URI is set, a Mongo store adapter implements the same
 * getUser/getGroup surface — services and commands don't change, because
 * they only ever touch plain documents. buildModels() lazy-requires
 * mongoose so the bot and tests run without it installed.
 */
function buildModels() {
  // eslint-disable-next-line global-require
  const mongoose = require('mongoose');

  const petSchema = new mongoose.Schema({
    species: String, name: String, level: { type: Number, default: 1 },
    xp: { type: Number, default: 0 }, hunger: { type: Number, default: 80 },
    bond: { type: Number, default: 0 }, battles: { type: Number, default: 0 },
    wins: { type: Number, default: 0 },
  }, { _id: false });

  const plotSchema = new mongoose.Schema({
    crop: String, plantedAt: Number, readyAt: Number,
  }, { _id: false });

  const userSchema = new mongoose.Schema({
    fbid: { type: String, unique: true, index: true, required: true },
    name: String,
    money: { type: Number, default: 500 },
    bank: { type: Number, default: 0 },
    gems: { type: Number, default: 0 },
    xp: { type: Number, default: 0 },
    level: { type: Number, default: 1 },
    hp: { type: Number, default: null },
    energy: { type: Number, default: 100 },
    energyUpdatedAt: Number,
    lastDailyDate: { type: String, default: '' },
    dailyStreak: { type: Number, default: 0 },
    inventory: { type: Map, of: Number, default: {} },
    pets: { type: [petSchema], default: [] },
    activePet: { type: Number, default: -1 },
    farm: { plots: { type: [plotSchema], default: [] } },
    skills: { type: mongoose.Schema.Types.Mixed, default: {} },
    stats: { type: mongoose.Schema.Types.Mixed, default: {} },
    partner: { type: mongoose.Schema.Types.Mixed, default: null },
    bestie: { type: mongoose.Schema.Types.Mixed, default: null },
    tools: { type: mongoose.Schema.Types.Mixed, default: {} },
    quests: { type: mongoose.Schema.Types.Mixed, default: null },
    debt: { type: Number, default: 0 },
    debtUntil: { type: Number, default: 0 },
    lastWeekly: { type: String, default: '' },
    lastMonthly: { type: String, default: '' },
    stocks: { type: mongoose.Schema.Types.Mixed, default: {} },
    stockBasis: { type: mongoose.Schema.Types.Mixed, default: {} },
    businesses: { type: [String], default: [] },
    pickShieldUntil: { type: Number, default: 0 },
    jailUntil: { type: Number, default: 0 },
    wanted: { type: Number, default: 0 },
    car: { type: String, default: null },
    weapon: { type: String, default: null },
  }, { timestamps: true });

  const groupSchema = new mongoose.Schema({
    threadId: { type: String, unique: true, index: true, required: true },
    name: String,
    settings: {
      prefix: { type: String, default: null },
      maintenance: { type: Boolean, default: false },
    },
    disabled: { type: [String], default: [] },
    banned: { type: mongoose.Schema.Types.Mixed, default: {} },
  }, { timestamps: true });

  return {
    User: mongoose.models.KlerkUser || mongoose.model('KlerkUser', userSchema),
    Group: mongoose.models.KlerkGroup || mongoose.model('KlerkGroup', groupSchema),
  };
}

async function connect(mongoUri) {
  if (!mongoUri) return null;
  // eslint-disable-next-line global-require
  const mongoose = require('mongoose');
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
  return mongoose.connection;
}

module.exports = { buildModels, connect };
