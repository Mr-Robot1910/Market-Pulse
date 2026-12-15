const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const AppError = require('../utils/AppError');
const { ROLES } = require('../utils/constants');
const { assertDatabaseReady } = require('../utils/queryHelpers');

/**
 * Remove sensitive fields from a User document or plain user object.
 * @param {object|null} user
 * @returns {object|null}
 */
function sanitizeUser(user) {
  if (!user) return null;
  const obj = typeof user.toJSON === 'function' ? user.toJSON() : { ...user };
  delete obj.passwordHash;
  delete obj.__v;
  return obj;
}

/**
 * Sign a JWT access token containing user ID and role.
 * @param {object} user
 * @returns {string}
 */
function signAuthToken(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

/**
 * Register a new user account with a default SalesRep role.
 * @param {{ name: string, email: string, password: string, phone?: string }} payload
 * @returns {Promise<{ user: object, token: string }>}
 */
async function registerUser(payload) {
  assertDatabaseReady();

  const normalizedEmail = String(payload.email || '')
    .trim()
    .toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail }).select('_id');
  if (existing) {
    throw new AppError('An account with this email already exists', 409, [
      { field: 'email', message: 'email already exists' },
    ]);
  }

  const salt = await bcrypt.genSalt(env.BCRYPT_SALT_ROUNDS);
  const passwordHash = await bcrypt.hash(String(payload.password), salt);

  const user = await User.create({
    name: String(payload.name || '').trim(),
    email: normalizedEmail,
    passwordHash,
    role: ROLES.SALES_REP,
    phone: payload.phone ? String(payload.phone).trim() : '',
  });

  const token = signAuthToken(user);
  return {
    user: sanitizeUser(user),
    token,
  };
}

/**
 * Authenticate an existing user by email and password.
 * Returns the same generic 401 message for unknown email or wrong password.
 * @param {{ email: string, password: string }} payload
 * @returns {Promise<{ user: object, token: string }>}
 */
async function loginUser(payload) {
  assertDatabaseReady();

  const normalizedEmail = String(payload.email || '')
    .trim()
    .toLowerCase();
  const genericErrorMessage = 'Invalid email or password';

  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!user) {
    throw new AppError(genericErrorMessage, 401);
  }

  const isPasswordValid = await bcrypt.compare(String(payload.password || ''), user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError(genericErrorMessage, 401);
  }

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated. Contact an administrator.', 401);
  }

  const token = signAuthToken(user);
  return {
    user: sanitizeUser(user),
    token,
  };
}

/**
 * Update the authenticated user's own profile (name and phone only; role changes blocked).
 * @param {string} userId
 * @param {{ name?: string, phone?: string }} payload
 * @returns {Promise<object>}
 */
async function updateOwnProfile(userId, payload) {
  assertDatabaseReady();

  const allowedFields = ['name', 'phone'];
  const updates = {};

  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(payload, field) && payload[field] !== undefined) {
      updates[field] = typeof payload[field] === 'string' ? payload[field].trim() : payload[field];
    }
  }

  const user = await User.findByIdAndUpdate(userId, updates, {
    new: true,
    runValidators: true,
  }).select('-passwordHash');

  if (!user) {
    throw new AppError('User not found', 404);
  }

  return sanitizeUser(user);
}

/**
 * Change the authenticated user's password after verifying currentPassword.
 * @param {string} userId
 * @param {{ currentPassword: string, newPassword: string }} payload
 */
async function changePassword(userId, { currentPassword, newPassword }) {
  assertDatabaseReady();

  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('User not found', 404);
  }

  const isCurrentValid = await bcrypt.compare(String(currentPassword || ''), user.passwordHash);
  if (!isCurrentValid) {
    throw new AppError('Current password is incorrect', 400);
  }

  const salt = await bcrypt.genSalt(env.BCRYPT_SALT_ROUNDS);
  user.passwordHash = await bcrypt.hash(String(newPassword), salt);
  await user.save();
}

module.exports = {
  sanitizeUser,
  signAuthToken,
  registerUser,
  loginUser,
  updateOwnProfile,
  changePassword,
};
