const express = require('express');
const { body, query } = require('express-validator');
const userController = require('../controllers/user.controller');
const { verifyJWT, authorizeRoles } = require('../middleware/auth.middleware');
const validateObjectId = require('../middleware/validateObjectId.middleware');
const validateRequest = require('../middleware/validateRequest.middleware');
const { ROLES, ROLE_LIST } = require('../utils/constants');

const router = express.Router();

router.use(verifyJWT);

router.get(
  '/assignees',
  authorizeRoles(ROLES.ADMIN, ROLES.SALES_MANAGER),
  userController.listAssignees
);

router.use(authorizeRoles(ROLES.ADMIN));

const listUsersValidation = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100'),
  query('role')
    .optional()
    .isIn(ROLE_LIST)
    .withMessage(`role must be one of: ${ROLE_LIST.join(', ')}`),
  query('isActive')
    .optional()
    .isIn(['true', 'false'])
    .withMessage('isActive must be true or false'),
];

const updateUserRoleValidation = [
  body('role')
    .trim()
    .notEmpty()
    .withMessage('role is required')
    .isIn(ROLE_LIST)
    .withMessage(`role must be one of: ${ROLE_LIST.join(', ')}`),
];

router.get('/', listUsersValidation, validateRequest, userController.listUsers);
router.patch(
  '/:id/role',
  validateObjectId('id'),
  updateUserRoleValidation,
  validateRequest,
  userController.updateUserRole
);

module.exports = router;
