const userService = require('../services/user.service');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

/**
 * GET /api/users (Admin only)
 */
const listUsers = asyncHandler(async (req, res) => {
  const result = await userService.listUsers(req.query);
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Users retrieved successfully',
  });
});

/**
 * PATCH /api/users/:id/role (Admin only)
 */
const updateUserRole = asyncHandler(async (req, res) => {
  const user = await userService.updateUserRole(req.params.id, req.body.role);
  return sendSuccess(res, {
    statusCode: 200,
    data: user,
    message: 'User role updated successfully',
  });
});

/**
 * GET /api/users/assignees (Admin & SalesManager)
 */
const listAssignees = asyncHandler(async (_req, res) => {
  const users = await userService.listAssignees();
  return sendSuccess(res, {
    statusCode: 200,
    data: users,
    message: 'Assignees retrieved successfully',
  });
});

module.exports = {
  listUsers,
  updateUserRole,
  listAssignees,
};
