'use strict';

const mongoose = require('mongoose');

/**
 * Run a callback in a MongoDB transaction. The driver retries transient
 * failures (including write conflicts) by re-running the callback, so the
 * callback must be safe to re-run from its current database state.
 */
async function withTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = { withTransaction };