'use strict';

/**
 * Structured logger with redaction.
 *
 * WhatsApp bots handle session files, message text, and user identifiers. This
 * logger never prints auth/session contents and redacts common secret key names
 * in metadata. Message bodies are intentionally not logged by default; transport
 * code logs counts and identifiers, not conversation content.
 */

const LOG_LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const SENSITIVE_KEY = /(password|passwd|token|secret|authorization|cookie|api[_-]?key|session|appstate|creds)/i;

function redact(value, depth = 0) {
  if (depth > 6) return '[too-deep]';
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : redact(val, depth + 1);
    }
    return out;
  }
  return value;
}

function createLogger(level = process.env.LOG_LEVEL || 'info', stream = console) {
  const threshold = LOG_LEVELS[level] ?? LOG_LEVELS.info;

  function emit(levelName, message, meta) {
    if ((LOG_LEVELS[levelName] ?? 20) < threshold) return;
    const entry = {
      time: new Date().toISOString(),
      level: levelName,
      message: String(message),
    };
    if (meta !== undefined) entry.meta = redact(meta);
    const line = JSON.stringify(entry);
    if (levelName === 'error') stream.error(line);
    else if (levelName === 'warn') stream.warn(line);
    else stream.log(line);
  }

  const child = (bindings) => {
    const base = emit;
    return {
      debug: (message, meta) => base('debug', message, { ...bindings, ...meta }),
      info: (message, meta) => base('info', message, { ...bindings, ...meta }),
      warn: (message, meta) => base('warn', message, { ...bindings, ...meta }),
      error: (message, meta) => base('error', message, { ...bindings, ...meta }),
    };
  };

  return {
    debug: (message, meta) => emit('debug', message, meta),
    info: (message, meta) => emit('info', message, meta),
    warn: (message, meta) => emit('warn', message, meta),
    error: (message, meta) => emit('error', message, meta),
    child,
  };
}

module.exports = { createLogger, redact, LOG_LEVELS };
