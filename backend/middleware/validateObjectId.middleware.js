const mongoose = require('mongoose');
const AppError = require('../utils/AppError');

/**
 * Validate that a route parameter is a valid MongoDB ObjectId before hitting the database.
 * @param {string} [paramName='id']
 * @returns {Function}
 */
function validateObjectId(paramName = 'id') {
  return (req, _res, next) => {
    const value = req.params[paramName];
    if (!mongoose.Types.ObjectId.isValid(value)) {
      return next(new AppError(`Invalid ${paramName}: '${value}' is not a valid ID.`, 400));
    }
    return next();
  };
}

module.exports = validateObjectId;
