const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const env = require('../config/env');
const { User } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Verify JWT Bearer token from Authorization header and attach active user to req.user.
 */
const verifyJWT = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required. Please provide a Bearer token.', 401));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError('Authentication token is missing.', 401));
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('Authentication token has expired.', 401));
    }
    return next(new AppError('Invalid authentication token.', 401));
  }

  const userId = decoded.id || decoded.sub;
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return next(new AppError('Invalid token payload.', 401));
  }

  const user = await User.findById(userId).select('-passwordHash');
  if (!user) {
    return next(new AppError('User belonging to this token no longer exists.', 401));
  }

  if (!user.isActive) {
    return next(new AppError('Your account has been deactivated. Contact an administrator.', 401));
  }

  req.user = user;
  return next();
});

/**
 * Restrict route access to users matching one of the allowed RBAC roles.
 * Must be placed after verifyJWT.
 * @param {...string} allowedRoles
 * @returns {Function}
 */
function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError('Forbidden: you do not have permission to perform this action.', 403)
      );
    }

    return next();
  };
}

module.exports = {
  verifyJWT,
  authorizeRoles,
};
