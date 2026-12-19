'use strict';
// Env-only configuration. No secrets in code, ever.
// dotenv is optional at runtime so the bot (and tests) work before `npm install`.
try { require('dotenv').config(); } catch { /* env already set by host */ }

const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

module.exports = {
  botName: process.env.BOT_NAME || 'The Klerk',
  prefix: process.env.BOT_PREFIX || '!',
  port: Number(process.env.PORT || 3000),
  // APPSTATE may be a JSON string (Render env) or a path to appstate.json (local).
  appstate: process.env.APPSTATE || '',
  appstatePath: process.env.APPSTATE_PATH || './appstate.json',
  ownerIds: list(process.env.ADMIN_IDS),
  mongoUri: process.env.MONGO_URI || '',
  autoReact: process.env.AUTO_REACT !== 'false',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  storePath: process.env.STORE_PATH || './data/store.json',
  // Economy tuning — one place to balance the whole game.
  tuning: {
    dailyReward: 1000,
    dailyStreakBonus: 100,
    starterMoney: 500,
    energyMax: 100,
    energyRegenPerMin: 2,
    bankInterestRate: 0.02, // applied on !daily for banked money
    jailMinutes: 5,
  },
};
