const mongoose = require('mongoose');
const env = require('./env');
const Company = require('../models/Company.model');

let listenersRegistered = false;

function registerConnectionListeners() {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('error', (err) => {
    console.error(`[db] ${new Date().toISOString()} MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    if (env.NODE_ENV !== 'test') {
      console.warn(
        `[db] ${new Date().toISOString()} MongoDB disconnected — awaiting driver reconnect`
      );
    }
  });

  mongoose.connection.on('reconnected', () => {
    if (env.NODE_ENV !== 'test') {
      console.log(
        `[db] ${new Date().toISOString()} MongoDB reconnected: ${mongoose.connection.host}/${mongoose.connection.name}`
      );
    }
  });
}

/**
 * Connect to MongoDB using Mongoose with automatic retry on transient connection drops.
 * @param {string} [uri] - Optional MongoDB connection string override.
 * @param {object} [options]
 * @param {number} [options.maxRetries=3]
 * @param {number} [options.retryDelayMs=2000]
 * @returns {Promise<mongoose.Connection>}
 */
async function connectDB(
  uri = env.MONGO_URI,
  { maxRetries = 3, retryDelayMs = 2000 } = {}
) {
  if (!uri) {
    throw new Error('Missing required environment variable: MONGO_URI');
  }

  mongoose.set('strictQuery', true);
  registerConnectionListeners();

  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        heartbeatFrequencyMS: 10000,
      });

      if (env.NODE_ENV !== 'test') {
        console.log(
          `[db] ${new Date().toISOString()} MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`
        );
      }
      return mongoose.connection;
    } catch (err) {
      lastError = err;
      console.warn(
        `[db] ${new Date().toISOString()} MongoDB connection attempt ${attempt}/${maxRetries} failed: ${err.message}`
      );

      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }

  throw lastError;
}

/**
 * Ensure the unique index on companies.domain exists at startup and log its status.
 * Failures are logged without crashing the server.
 * @returns {Promise<boolean>}
 */
async function ensureCompanyDomainIndex() {
  try {
    await Company.createIndexes();
    const indexes = await Company.collection.indexes();
    const exists = indexes.some(
      (idx) => idx.key && idx.key.domain === 1 && idx.unique === true
    );
    console.log(
      `[db] ${new Date().toISOString()} companies.domain unique index exists: ${exists}`
    );
    return exists;
  } catch (err) {
    console.error(
      `[db] ${new Date().toISOString()} Failed to ensure companies.domain unique index (name=${err.name}, code=${err.code ?? 'N/A'}): ${err.message}`
    );
    return false;
  }
}

/**
 * Gracefully close the active MongoDB connection.
 */
async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = {
  connectDB,
  ensureCompanyDomainIndex,
  disconnectDB,
};
