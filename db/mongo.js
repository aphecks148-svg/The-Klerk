'use strict';

const mongoose = require('mongoose');

/**
 * Connect/disconnect Mongo. The URI is never logged. Throws on failure so the
 * caller can decide whether to refuse to start.
 */
async function connectMongo(uri, dbName) {
  if (!uri) throw new Error('MONGODB_URI is required');
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    dbName: dbName || undefined,
    serverSelectionTimeoutMS: 5000,
  });
  return mongoose.connection;
}

function isMongoReady() {
  return mongoose.connection.readyState === 1;
}

async function disconnectMongo() {
  await mongoose.disconnect();
}

module.exports = { connectMongo, disconnectMongo, isMongoReady, mongoose };
