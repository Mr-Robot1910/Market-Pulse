const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');
const AppError = require('../utils/AppError');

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

const authRateLimiter = createAuthRateLimiter();

module.exports = {
  createAuthRateLimiter,
  authRateLimiter,
};
