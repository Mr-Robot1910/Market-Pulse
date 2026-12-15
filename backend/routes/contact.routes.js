const express = require('express');
const { body, query } = require('express-validator');
const contactController = require('../controllers/contact.controller');
const { verifyJWT, authorizeRoles } = require('../middleware/auth.middleware');
const validateObjectId = require('../middleware/validateObjectId.middleware');
const validateRequest = require('../middleware/validateRequest.middleware');
const { ROLES } = require('../utils/constants');

const router = express.Router();

router.use(verifyJWT);

const READ_ROLES = [
  ROLES.ADMIN,
  ROLES.SALES_MANAGER,
  ROLES.SALES_REP,
  ROLES.MARKETING_MANAGER,
];
const WRITE_ROLES = [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP];

const listContactsValidation = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100'),
  query('companyId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('companyId must be a valid company ID'),
  query('isPrimary')
    .optional({ values: 'falsy' })
    .isIn(['true', 'false'])
    .withMessage('isPrimary must be true or false'),
  query('sortBy')
    .optional()
    .isIn(['createdAt', 'firstName', 'lastName', 'isPrimary'])
    .withMessage('sortBy must be one of: createdAt, firstName, lastName, isPrimary'),
  query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('sortOrder must be asc or desc'),
];

const createContactValidation = [
  body('companyId')
    .trim()
    .notEmpty()
    .withMessage('companyId is required')
    .isMongoId()
    .withMessage('companyId must be a valid company ID'),
  body('firstName')
    .trim()
    .notEmpty()
    .withMessage('First name is required')
    .isLength({ max: 80 })
    .withMessage('First name cannot exceed 80 characters'),
  body('lastName')
    .trim()
    .notEmpty()
    .withMessage('Last name is required')
    .isLength({ max: 80 })
    .withMessage('Last name cannot exceed 80 characters'),
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please provide a valid email address'),
  body('phone').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }),
  body('jobTitle').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('department').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('isPrimary').optional().isBoolean().withMessage('isPrimary must be a boolean'),
  body('linkedInUrl')
    .optional({ values: 'falsy' })
    .isURL({ require_protocol: true })
    .withMessage('linkedInUrl must be a valid URL including http:// or https://'),
];

const updateContactValidation = [
  body('companyId')
    .optional()
    .trim()
    .isMongoId()
    .withMessage('companyId must be a valid company ID'),
  body('firstName')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('First name cannot be empty')
    .isLength({ max: 80 })
    .withMessage('First name cannot exceed 80 characters'),
  body('lastName')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Last name cannot be empty')
    .isLength({ max: 80 })
    .withMessage('Last name cannot exceed 80 characters'),
  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email address'),
  body('phone').optional({ values: 'null' }).isString().trim().isLength({ max: 30 }),
  body('jobTitle').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('department').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('isPrimary').optional().isBoolean().withMessage('isPrimary must be a boolean'),
  body('linkedInUrl')
    .optional({ values: 'falsy' })
    .isURL({ require_protocol: true })
    .withMessage('linkedInUrl must be a valid URL including http:// or https://'),
];

router.get(
  '/',
  authorizeRoles(...READ_ROLES),
  listContactsValidation,
  validateRequest,
  contactController.listContacts
);
router.get(
  '/:id',
  authorizeRoles(...READ_ROLES),
  validateObjectId('id'),
  contactController.getContactById
);
router.post(
  '/',
  authorizeRoles(...WRITE_ROLES),
  createContactValidation,
  validateRequest,
  contactController.createContact
);
router.put(
  '/:id',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  updateContactValidation,
  validateRequest,
  contactController.updateContact
);
router.patch(
  '/:id',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  updateContactValidation,
  validateRequest,
  contactController.updateContact
);
router.delete(
  '/:id',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  contactController.deleteContact
);

module.exports = router;
