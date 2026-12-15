const express = require('express');
const { body, query } = require('express-validator');
const leadController = require('../controllers/lead.controller');
const { verifyJWT, authorizeRoles } = require('../middleware/auth.middleware');
const validateObjectId = require('../middleware/validateObjectId.middleware');
const validateRequest = require('../middleware/validateRequest.middleware');
const { LEAD_STATUSES, ROLES } = require('../utils/constants');

const router = express.Router();

router.use(verifyJWT);

const READ_ROLES = [
  ROLES.ADMIN,
  ROLES.SALES_MANAGER,
  ROLES.SALES_REP,
  ROLES.MARKETING_MANAGER,
];
const WRITE_ROLES = [ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP];

const listLeadsValidation = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100'),
  query('status')
    .optional({ values: 'falsy' })
    .isIn(LEAD_STATUSES)
    .withMessage(`status must be one of: ${LEAD_STATUSES.join(', ')}`),
  query('companyId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('companyId must be a valid company ID'),
  query('assignedTo')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('assignedTo must be a valid user ID'),
  query('sortBy')
    .optional()
    .isIn(['createdAt', 'estimatedValue', 'expectedCloseDate', 'followUpDate', 'status'])
    .withMessage(
      'sortBy must be one of: createdAt, estimatedValue, expectedCloseDate, followUpDate, status'
    ),
  query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('sortOrder must be asc or desc'),
];

const createLeadValidation = [
  body('companyId')
    .trim()
    .notEmpty()
    .withMessage('companyId is required')
    .isMongoId()
    .withMessage('companyId must be a valid company ID'),
  body('contactId')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('contactId must be a valid contact ID'),
  body('assignedTo')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('assignedTo must be a valid user ID'),
  body('title')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 160 })
    .withMessage('title cannot exceed 160 characters'),
  body('status')
    .optional()
    .isIn(LEAD_STATUSES)
    .withMessage(`status must be one of: ${LEAD_STATUSES.join(', ')}`),
  body('source').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('estimatedValue')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('estimatedValue must be a non-negative number'),
  body('expectedCloseDate')
    .optional({ values: 'null' })
    .isISO8601()
    .withMessage('expectedCloseDate must be a valid ISO date'),
  body('followUpDate')
    .optional({ values: 'null' })
    .isISO8601()
    .withMessage('followUpDate must be a valid ISO date'),
];

const updateLeadValidation = [
  body('companyId')
    .optional()
    .trim()
    .isMongoId()
    .withMessage('companyId must be a valid company ID'),
  body('contactId')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('contactId must be a valid contact ID'),
  body('assignedTo')
    .optional({ values: 'null' })
    .isMongoId()
    .withMessage('assignedTo must be a valid user ID'),
  body('title')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('title cannot be empty')
    .isLength({ max: 160 })
    .withMessage('title cannot exceed 160 characters'),
  body('status')
    .optional()
    .isIn(LEAD_STATUSES)
    .withMessage(`status must be one of: ${LEAD_STATUSES.join(', ')}`),
  body('source').optional({ values: 'null' }).isString().trim().isLength({ max: 100 }),
  body('estimatedValue')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('estimatedValue must be a non-negative number'),
  body('expectedCloseDate')
    .optional({ values: 'null' })
    .isISO8601()
    .withMessage('expectedCloseDate must be a valid ISO date'),
  body('followUpDate')
    .optional({ values: 'null' })
    .isISO8601()
    .withMessage('followUpDate must be a valid ISO date'),
];

const updateStatusValidation = [
  body('status')
    .trim()
    .notEmpty()
    .withMessage('status is required')
    .isIn(LEAD_STATUSES)
    .withMessage(`status must be one of: ${LEAD_STATUSES.join(', ')}`),
];

const addNoteValidation = [
  body('text')
    .trim()
    .notEmpty()
    .withMessage('Note text is required')
    .isLength({ max: 2000 })
    .withMessage('Note text cannot exceed 2000 characters'),
];

router.get(
  '/',
  authorizeRoles(...READ_ROLES),
  listLeadsValidation,
  validateRequest,
  leadController.listLeads
);
router.get(
  '/:id',
  authorizeRoles(...READ_ROLES),
  validateObjectId('id'),
  leadController.getLeadById
);
router.post(
  '/',
  authorizeRoles(...WRITE_ROLES),
  createLeadValidation,
  validateRequest,
  leadController.createLead
);
router.put(
  '/:id',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  updateLeadValidation,
  validateRequest,
  leadController.updateLead
);
router.patch(
  '/:id/status',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  updateStatusValidation,
  validateRequest,
  leadController.updateLeadStatus
);
router.post(
  '/:id/notes',
  authorizeRoles(...WRITE_ROLES),
  validateObjectId('id'),
  addNoteValidation,
  validateRequest,
  leadController.addLeadNote
);
router.delete(
  '/:id',
  authorizeRoles(ROLES.ADMIN),
  validateObjectId('id'),
  leadController.deleteLead
);

module.exports = router;
