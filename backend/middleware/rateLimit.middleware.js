const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { TRACKING_RATE_LIMIT } = require('../utils/constants');

/**
 * Create a rate limiter for public authentication endpoints (login and register).
 * @param {object} [options]
 * @param {number} [options.windowMs]
 * @param {number} [options.max]
 */
function createAuthRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || env.AUTH_RATE_LIMIT_WINDOW_MS,
    max: options.max || env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError('Too many authentication attempts. Please try again later.', 429));
    },
  });
}

/**
 * Create a rate limiter for public website activity tracking ingestion.
 * @param {object} [options]
 * @param {number} [options.windowMs]
 * @param {number} [options.max]
 */
function createTrackingRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || TRACKING_RATE_LIMIT.WINDOW_MS,
    max: options.max || TRACKING_RATE_LIMIT.MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError('Tracking rate limit exceeded. Please slow down.', 429));
    },
  });
}

const authRateLimiter = createAuthRateLimiter();
const trackingRateLimiter = createTrackingRateLimiter();

module.exports = {
  createAuthRateLimiter,
  createTrackingRateLimiter,
  authRateLimiter,
  trackingRateLimiter,
};
