const express = require('express');
const cors = require('cors');
const { body, query } = require('express-validator');
const activityController = require('../controllers/activity.controller');
const { verifyJWT, authorizeRoles } = require('../middleware/auth.middleware');
const { trackingRateLimiter } = require('../middleware/rateLimit.middleware');
const validateObjectId = require('../middleware/validateObjectId.middleware');
const validateRequest = require('../middleware/validateRequest.middleware');
const { EVENT_TYPES, ROLES } = require('../utils/constants');

const router = express.Router();

const READ_ROLES = [
  ROLES.ADMIN,
  ROLES.SALES_MANAGER,
  ROLES.SALES_REP,
  ROLES.MARKETING_MANAGER,
];

const RECALCULATE_ROLES = [
  ROLES.ADMIN,
  ROLES.SALES_MANAGER,
  ROLES.MARKETING_MANAGER,
];

const publicTrackingCors = cors({ origin: true, methods: ['POST', 'OPTIONS'] });

const trackActivityValidation = [
  body('eventId')
    .trim()
    .notEmpty()
    .withMessage('eventId is required for idempotent tracking')
    .isLength({ max: 120 })
    .withMessage('eventId cannot exceed 120 characters'),
  body('eventType')
    .trim()
    .notEmpty()
    .withMessage('eventType is required')
    .isIn(EVENT_TYPES)
    .withMessage(`eventType must be one of: ${EVENT_TYPES.join(', ')}`),
  body('companyId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('companyId must be a valid company ID'),
  body('contactId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('contactId must be a valid contact ID'),
  body('domain')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 200 })
    .withMessage('domain cannot exceed 200 characters'),
  body('email')
    .optional({ values: 'falsy' })
    .isEmail()
    .withMessage('email must be a valid email address'),
  body('pageUrl')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 500 })
    .withMessage('pageUrl cannot exceed 500 characters'),
  body('sessionId')
    .optional({ values: 'falsy' })
    .isString()
    .trim()
    .isLength({ max: 120 })
    .withMessage('sessionId cannot exceed 120 characters'),
  body('occurredAt')
    .optional({ values: 'null' })
    .isISO8601()
    .withMessage('occurredAt must be a valid ISO date'),
  body('metadata')
    .optional({ values: 'null' })
    .isObject()
    .withMessage('metadata must be an object'),
];

const listActivitiesValidation = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100'),
  query('companyId')
    .optional({ values: 'falsy' })
    .isMongoId()
    .withMessage('companyId must be a valid company ID'),
  query('eventType')
    .optional({ values: 'falsy' })
    .isIn(EVENT_TYPES)
    .withMessage(`eventType must be one of: ${EVENT_TYPES.join(', ')}`),
  query('startDate')
    .optional({ values: 'falsy' })
    .isISO8601()
    .withMessage('startDate must be a valid ISO date'),
  query('endDate')
    .optional({ values: 'falsy' })
    .isISO8601()
    .withMessage('endDate must be a valid ISO date'),
];

/**
 * Public website activity ingestion endpoint (per brief: POST /api/activities).
 * Note: Per-company trackingKey verification is not yet enforced in Stage 6 and is
 * tracked in the Stage 11 security hardening list.
 */
router.options('/', publicTrackingCors);
router.post(
  '/',
  publicTrackingCors,
  trackingRateLimiter,
  trackActivityValidation,
  validateRequest,
  activityController.trackActivity
);

// Authenticated MarketPulse read & recalculation routes
router.get(
  '/',
  verifyJWT,
  authorizeRoles(...READ_ROLES),
  listActivitiesValidation,
  validateRequest,
  activityController.listActivities
);

router.get(
  '/company/:companyId',
  verifyJWT,
  authorizeRoles(...READ_ROLES),
  validateObjectId('companyId'),
  listActivitiesValidation,
  validateRequest,
  activityController.getCompanyActivities
);

router.post(
  '/company/:companyId/recalculate',
  verifyJWT,
  authorizeRoles(...RECALCULATE_ROLES),
  validateObjectId('companyId'),
  activityController.recalculateIntent
);

module.exports = router;
