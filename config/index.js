'use strict';

/**
 * Environment configuration.
 *
 * No credentials are stored here. Everything comes from the environment or a
 * local .env that is git-ignored. Paths are resolved relative to the project.
 */

const path = require('path');

require('dotenv').config();

function env(name, fallback = '') {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}

function envBool(name, fallback = false) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return /^(true|1|yes|on)$/i.test(value.trim());
}

function envInt(name, fallback) {
  const parsed = Number.parseInt(process.env[name], 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const port = envInt('PORT', 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`Invalid PORT "${process.env.PORT}": expected an integer 1-65535`);
}

function idList(name) {
  return env(name, '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const config = {
  NODE_ENV: env('NODE_ENV', 'development'),
  PORT: port,
  HOST: env('HOST', '0.0.0.0'),
  LOG_LEVEL: env('LOG_LEVEL', 'info'),

  // Permission roles. Owner IDs outrank admins, admins outrank moderators.
  OWNER_IDS: idList('OWNER_IDS'),
  ADMIN_IDS: idList('ADMIN_IDS'),
  MODERATOR_IDS: idList('MODERATOR_IDS'),

  WA_ENABLED: envBool('WA_ENABLED', true),
  WA_NUMBER: env('WA_NUMBER', ''),
  WA_AUTH_DIR: path.resolve(process.cwd(), env('WA_AUTH_DIR', './auth')),
  WA_PRINT_QR: envBool('WA_PRINT_QR', false),
  WA_RECONNECT_BASE_MS: envInt('WA_RECONNECT_BASE_MS', 1000),
  WA_RECONNECT_MAX_MS: envInt('WA_RECONNECT_MAX_MS', 60000),

  // ── Database ────────────────────────────────────────────────────
  MONGODB_URI: env('MONGODB_URI', ''),
  DB_NAME: env('DB_NAME', 'ikon-whatsapp'),
};

module.exports = { config };
