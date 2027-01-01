'use strict';

/**
 * Keep command/transport failures inside their boundary. A handler failure must
 * never take down the process or surface as an unhandled rejection.
 */

function withErrorBoundary(label, fn, logger, fallback = null) {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      if (logger) {
        logger.error(`${label} failed`, {
          error: err && err.message ? err.message : String(err),
          stack: err && err.stack ? err.stack.split('\n').slice(0, 6).join('\n') : undefined,
        });
      }
      return fallback;
    }
  };
}

function isOperationalError(err) {
  return Boolean(err && (err.type === 'operational' || err.retryable === true || err.code === 'ETIMEDOUT'));
}

module.exports = { withErrorBoundary, isOperationalError };
