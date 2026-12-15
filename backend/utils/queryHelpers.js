const mongoose = require('mongoose');
const AppError = require('./AppError');

/**
 * Fail fast with 503 if MongoDB is not currently connected (readyState !== 1).
 */
function assertDatabaseReady() {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database unavailable, try again', 503);
  }
}

/**
 * Escape special regular-expression characters in user-supplied search strings.
 * @param {string} value
 * @returns {string}
 */
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  assertDatabaseReady,
  escapeRegex,
};
