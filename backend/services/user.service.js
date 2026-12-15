const { User } = require('../models');
const AppError = require('../utils/AppError');
const { ROLE_LIST } = require('../utils/constants');
const { assertDatabaseReady, escapeRegex } = require('../utils/queryHelpers');
const { sanitizeUser } = require('./auth.service');

/**
 * List users with optional search, role, and active-status filtering (Admin only).
 * @param {object} query
 */
async function listUsers(query = {}) {
  assertDatabaseReady();

  const filter = {};

  if (query.search && String(query.search).trim()) {
    const pattern = escapeRegex(String(query.search).trim());
    const regex = { $regex: pattern, $options: 'i' };
    filter.$or = [{ name: regex }, { email: regex }];
  }

  if (query.role && String(query.role).trim()) {
    filter.role = String(query.role).trim();
  }

  if (query.isActive === 'true' || query.isActive === true) {
    filter.isActive = true;
  } else if (query.isActive === 'false' || query.isActive === false) {
    filter.isActive = false;
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find(filter)
      .select('-passwordHash')
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    users: users.map(sanitizeUser),
    total,
    page,
    limit,
    totalPages,
  };
}

/**
 * Update a user's RBAC role (Admin only).
 * @param {string} userId
 * @param {string} role
 */
async function updateUserRole(userId, role) {
  assertDatabaseReady();

  if (!ROLE_LIST.includes(role)) {
    throw new AppError(`Role must be one of: ${ROLE_LIST.join(', ')}`, 400);
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { role },
    { new: true, runValidators: true }
  ).select('-passwordHash');

  if (!user) {
    throw new AppError('User not found', 404);
  }

  return sanitizeUser(user);
}

/**
 * List active users eligible for account/lead ownership assignment (Admin & SalesManager).
 */
async function listAssignees() {
  assertDatabaseReady();
  const users = await User.find({ isActive: true })
    .select('_id name email role')
    .sort({ name: 1 });
  return users.map(sanitizeUser);
}

module.exports = {
  listUsers,
  updateUserRole,
  listAssignees,
};
