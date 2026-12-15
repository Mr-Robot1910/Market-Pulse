const authService = require('../services/auth.service');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * POST /api/auth/register
 */
const register = asyncHandler(async (req, res) => {
  const result = await authService.registerUser(req.body);
  return sendSuccess(res, {
    statusCode: 201,
    data: result,
    message: 'User registered successfully',
  });
});

/**
 * POST /api/auth/login
 */
const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.body);
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Signed in successfully',
  });
});

/**
 * POST /api/auth/logout
 */
const logout = asyncHandler(async (_req, res) => {
  return sendSuccess(res, {
    statusCode: 200,
    data: null,
    message: 'Logged out successfully',
  });
});

/**
 * GET /api/auth/me
 */
const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    statusCode: 200,
    data: authService.sanitizeUser(req.user),
    message: 'Profile retrieved successfully',
  });
});

/**
 * PUT /api/auth/me
 */
const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateOwnProfile(req.user._id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    data: user,
    message: 'Profile updated successfully',
  });
});

/**
 * PUT /api/auth/password
 */
const updatePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user._id, req.body);
  return sendSuccess(res, {
    statusCode: 200,
    data: null,
    message: 'Password updated successfully',
  });
});

module.exports = {
  register,
  login,
  logout,
  getMe,
  updateMe,
  updatePassword,
};
