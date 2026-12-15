const express = require('express');
const { body, query } = require('express-validator');
const companyController = require('../controllers/company.controller');
const { verifyJWT, authorizeRoles } = require('../middleware/auth.middleware');
const validateObjectId = require('../middleware/validateObjectId.middleware');
const validateRequest = require('../middleware/validateRequest.middleware');
const {
  ROLES,
  COMPANY_SIZES,
  COMPANY_STATUSES,
  INTENT_LEVEL_LIST,
} = require('../utils/constants');

const router = express.Router();

router.use(verifyJWT);

const READ_ROLES = [
  ROLES.ADMIN,
  ROLES.SALES_MANAGER,
  ROLES.SALES_REP,
  ROLES.MARKETING_MANAGER,
];
const WRITE_ROLES = [ROLES.ADMIN, ROLES.SALES_MANAGER];

const listCompaniesValidation = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100'),
  query('companySize')
    .optional()
    .isIn(COMPANY_SIZES)
    .withMessage(`companySize must be one of: ${COMPANY_SIZES.join(', ')}`),
  query('status')
    .optional()
    .isIn(COMPANY_STATUSES)
    .withMessage(`status must be one of: ${COMPANY_STATUSES.join(', ')}`),
  query('intentLevel')
    .optional()
    .isIn(INTENT_LEVEL_LIST)
    .withMessage(`intentLevel must be one of: ${INTENT_LEVEL_LIST.join(', ')}`),
  query('sortBy')
    .optional()
    .isIn(['intentScore', 'annualRevenue', 'createdAt'])
    .withMessage('sortBy must be one of: intentScore, annualRevenue, createdAt'),
  query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('sortOrder must be asc or desc'),
];

const createCompanyValidation = [
  body('name').trim().notEmpty().withMessage('Company name is required'),
  body('domain')
    .trim()
    .notEmpty()
    .withMessage('Company domain is required')
    .matches(/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/)
    .withMessage('domain must be a valid hostname (e.g., zaverijewels.in)'),
  body('industry').optional().isString().trim(),
  body('companySize')
    .optional()
    .isIn(COMPANY_SIZES)
    .withMessage(`companySize must be one of: ${COMPANY_SIZES.join(', ')}`),
  body('status')
    .optional()
    .isIn(COMPANY_STATUSES)
    .withMessage(`status must be one of: ${COMPANY_STATUSES.join(', ')}`),
  body('city').optional().isString().trim(),
  body('state').optional().isString().trim(),
  body('website')
    .optional({ values: 'falsy' })
    .isURL({ require_protocol: true })
    .withMessage('website must be a valid URL including http:// or https://'),
  body('annualRevenue')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('annualRevenue must be a non-negative number'),
  body('assignedTo')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('assignedTo must be a valid user ID'),
];

const updateCompanyValidation = [
  body('name').optional().trim().notEmpty().withMessage('Company name cannot be empty'),
  body('domain')
    .optional()
    .trim()
    .matches(/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/)
    .withMessage('domain must be a valid hostname (e.g., zaverijewels.in)'),
  body('industry').optional().isString().trim(),
  body('companySize')
    .optional()
    .isIn(COMPANY_SIZES)
    .withMessage(`companySize must be one of: ${COMPANY_SIZES.join(', ')}`),
  body('status')
    .optional()
    .isIn(COMPANY_STATUSES)
    .withMessage(`status must be one of: ${COMPANY_STATUSES.join(', ')}`),
  body('city').optional().isString().trim(),
  body('state').optional().isString().trim(),
  body('website')
    .optional({ values: 'falsy' })
    .isURL({ require_protocol: true })
    .withMessage('website must be a valid URL including http:// or https://'),
  body('annualRevenue')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('annualRevenue must be a non-negative number'),
  body('isArchived').optional().isBoolean().withMessage('isArchived must be a boolean'),
  body('assignedTo')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('assignedTo must be a valid user ID'),
];

router.get(
  '/',
  authorizeRoles(...READ_ROLES),
  listCompaniesValidation,
  validateRequest,
  companyController.listCompanies
);
router.get(
  '/:id',
  authorizeRoles(...READ_ROLES),
  validateObjectId('id'),
  companyController.getCompanyById
);
router.post(
  '/',
  authorizeRoles(...WRITE_ROLES),
  createCompanyValidation,
  validateRequest,
  companyController.createCompany
);
router.patch(
  '/:id',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  updateCompanyValidation,
  validateRequest,
  companyController.updateCompany
);
router.put(
  '/:id',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  updateCompanyValidation,
  validateRequest,
  companyController.updateCompany
);
router.delete(
  '/:id',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  companyController.archiveCompany
);

module.exports = router;
