const { validationResult } = require('express-validator');
const AppError = require('../utils/AppError');

/**
 * Collect express-validator errors and forward a structured 400 AppError if invalid.
 */
function validateRequest(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  const details = result.array().map((err) => ({
    field: err.path || err.param || 'unknown',
    message: err.msg,
  }));

  return next(new AppError('Validation failed', 400, details));
}

module.exports = validateRequest;
