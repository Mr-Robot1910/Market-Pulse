const ROLES = Object.freeze({
  ADMIN: 'Admin',
  SALES_MANAGER: 'SalesManager',
  SALES_REP: 'SalesRep',
  MARKETING_MANAGER: 'MarketingManager',
});

const ROLE_LIST = Object.freeze(Object.values(ROLES));

const COMPANY_SIZES = Object.freeze(['1-10', '11-50', '51-200', '201-500', '500+']);

const COMPANY_STATUSES = Object.freeze(['Prospect', 'Customer', 'Inactive']);

const INTENT_LEVELS = Object.freeze({
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
});

const INTENT_LEVEL_LIST = Object.freeze(Object.values(INTENT_LEVELS));

const INTENT_THRESHOLDS = Object.freeze({
  MEDIUM_MIN: 40,
  HIGH_MIN: 70,
});

const LEAD_STATUSES = Object.freeze([
  'New',
  'Contacted',
  'Qualified',
  'Proposal',
  'Negotiation',
  'Converted',
  'Lost',
]);

const LEAD_STATUS_TRANSITIONS = Object.freeze({
  New: Object.freeze(['Contacted', 'Lost']),
  Contacted: Object.freeze(['Qualified', 'Lost']),
  Qualified: Object.freeze(['Proposal', 'Lost']),
  Proposal: Object.freeze(['Negotiation', 'Converted', 'Lost']),
  Negotiation: Object.freeze(['Converted', 'Lost']),
  Lost: Object.freeze(['New']),
  Converted: Object.freeze([]),
});

const EVENT_TYPES = Object.freeze([
  'HOMEPAGE_VISIT',
  'PRODUCT_VISIT',
  'PRICING_VISIT',
  'BROCHURE_DOWNLOAD',
  'CONTACT_SUBMIT',
  'REPEAT_VISIT',
]);

const EVENT_WEIGHTS = Object.freeze({
  HOMEPAGE_VISIT: 5,
  PRODUCT_VISIT: 10,
  PRICING_VISIT: 20,
  BROCHURE_DOWNLOAD: 15,
  CONTACT_SUBMIT: 30,
  REPEAT_VISIT: 10,
});

const INTENT_LOOKBACK_DAYS = 90;

const TRACKING_RATE_LIMIT = Object.freeze({
  WINDOW_MS: 60 * 1000, // 1 minute
  MAX_REQUESTS: 120,
});

const CAMPAIGN_CHANNELS = Object.freeze([
  'Email',
  'LinkedIn',
  'Webinar',
  'Retargeting',
  'Direct',
]);

const CAMPAIGN_STATUSES = Object.freeze(['Draft', 'Active', 'Paused', 'Completed']);

const CAMPAIGN_ACCOUNT_STATUSES = Object.freeze([
  'Targeted',
  'Engaged',
  'Converted',
  'OptedOut',
]);

const TASK_PRIORITIES = Object.freeze(['Low', 'Medium', 'High']);

const TASK_STATUSES = Object.freeze([
  'Pending',
  'In Progress',
  'Completed',
  'Overdue',
]);

const NOTIFICATION_TYPES = Object.freeze([
  'intent_spike',
  'lead_assigned',
  'task_due',
  'campaign_update',
  'system',
]);

const DEFAULT_BCRYPT_SALT_ROUNDS = 10;

const AUTH_RATE_LIMIT = Object.freeze({
  WINDOW_MS: 15 * 60 * 1000, // 15 minutes
  MAX_REQUESTS: 10,
});

module.exports = {
  ROLES,
  ROLE_LIST,
  COMPANY_SIZES,
  COMPANY_STATUSES,
  INTENT_LEVELS,
  INTENT_LEVEL_LIST,
  INTENT_THRESHOLDS,
  LEAD_STATUSES,
  LEAD_STATUS_TRANSITIONS,
  EVENT_TYPES,
  EVENT_WEIGHTS,
  INTENT_LOOKBACK_DAYS,
  TRACKING_RATE_LIMIT,
  CAMPAIGN_CHANNELS,
  CAMPAIGN_STATUSES,
  CAMPAIGN_ACCOUNT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  NOTIFICATION_TYPES,
  DEFAULT_BCRYPT_SALT_ROUNDS,
  AUTH_RATE_LIMIT,
};
