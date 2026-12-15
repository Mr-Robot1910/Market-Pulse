export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '500+'];
export const COMPANY_STATUSES = ['Prospect', 'Customer', 'Inactive'];
export const INTENT_LEVELS = ['High', 'Medium', 'Low'];

export const EVENT_TYPES = [
  'HOMEPAGE_VISIT',
  'PRODUCT_VISIT',
  'PRICING_VISIT',
  'BROCHURE_DOWNLOAD',
  'CONTACT_SUBMIT',
  'REPEAT_VISIT',
];

export const EVENT_TYPE_META = {
  HOMEPAGE_VISIT: {
    label: 'Homepage Visit',
    points: 5,
    badge: 'neutral',
    defaultUrl: '/',
  },
  PRODUCT_VISIT: {
    label: 'Product Visit',
    points: 10,
    badge: 'info',
    defaultUrl: '/features/multi-store-pos',
  },
  PRICING_VISIT: {
    label: 'Pricing Visit',
    points: 20,
    badge: 'medium',
    defaultUrl: '/pricing',
  },
  BROCHURE_DOWNLOAD: {
    label: 'Brochure Download',
    points: 15,
    badge: 'medium',
    defaultUrl: '/resources/gst-hallmarking-brochure',
  },
  CONTACT_SUBMIT: {
    label: 'Contact / Demo Submit',
    points: 30,
    badge: 'high',
    defaultUrl: '/demo',
  },
  REPEAT_VISIT: {
    label: 'Repeat Visit',
    points: 10,
    badge: 'info',
    defaultUrl: '/returning-visit',
  },
};

export const INTENT_BADGE_VARIANT = {
  High: 'high',
  Medium: 'medium',
  Low: 'low',
};

export const COMPANY_STATUS_VARIANT = {
  Prospect: 'info',
  Customer: 'success',
  Inactive: 'neutral',
};

/**
 * Format annual revenue in compact Indian Rupee style when large, or standard INR.
 * @param {number|string|null|undefined} amount
 * @returns {string}
 */
export function formatInrCurrency(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    return '—';
  }
  if (num >= 10000000) {
    return `₹${(num / 10000000).toFixed(2).replace(/\.00$/, '')} Cr`;
  }
  if (num >= 100000) {
    return `₹${(num / 100000).toFixed(2).replace(/\.00$/, '')} L`;
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

/**
 * Format a date string into a readable short label.
 * @param {string|Date|null|undefined} value
 * @returns {string}
 */
export function formatShortDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Format a date/time string into a readable timestamp for timelines.
 * @param {string|Date|null|undefined} value
 * @returns {string}
 */
export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Check if current user role can create/edit/archive companies.
 * @param {string|undefined} role
 */
export function canWriteCompanies(role) {
  return role === 'Admin' || role === 'SalesManager';
}

/**
 * Check if current user role can create/edit/delete contacts.
 * @param {string|undefined} role
 */
export function canWriteContacts(role) {
  return role === 'Admin' || role === 'SalesManager' || role === 'SalesRep';
}

/**
 * Check if current user role can manually log/simulate company activities.
 * @param {string|undefined} role
 */
export function canLogActivities(role) {
  return (
    role === 'Admin' ||
    role === 'SalesManager' ||
    role === 'SalesRep' ||
    role === 'MarketingManager'
  );
}

/**
 * Check if current user role can trigger intent score recalculation.
 * @param {string|undefined} role
 */
export function canRecalculateIntent(role) {
  return role === 'Admin' || role === 'SalesManager' || role === 'MarketingManager';
}
