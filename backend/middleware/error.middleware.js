const env = require('../config/env');
const AppError = require('../utils/AppError');
const { sendError } = require('../utils/apiResponse');

function redactMongoUri(text) {
  return String(text || '').replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, 'mongodb://[REDACTED]');
}

/**
 * Catch unmatched routes and forward a 404 AppError.
 */
function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

/**
 * Global Express error handling middleware.
 */
function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details = err.details || null;

  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON in request body';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Database validation failed';
    details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const duplicateFields = Object.keys(err.keyValue || {});
    message =
      duplicateFields.length > 0
        ? `Duplicate value for ${duplicateFields.join(', ')}`
        : 'Duplicate resource conflict';
    details = duplicateFields.map((field) => ({
      field,
      message: `${field} already exists`,
    }));
  } else if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token.';
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired.';
  }

  const nodeEnv = process.env.NODE_ENV || env.NODE_ENV;
  const isProd = nodeEnv === 'production';

  if (statusCode >= 500) {
    if (nodeEnv !== 'test') {
      const errName = err.name || 'Error';
      const errCode = err.code !== undefined ? err.code : 'N/A';
      const errMsg = redactMongoUri(err.message || 'Unknown error');
      console.error(`[error] 500 | name=${errName} | code=${errCode} | message=${errMsg}`);
    }
    if (isProd) {
      message = 'Internal server error';
      details = null;
    }
  }

  return sendError(res, { statusCode, message, details });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
