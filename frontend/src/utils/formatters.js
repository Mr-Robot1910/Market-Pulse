export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '500+'];
export const COMPANY_STATUSES = ['Prospect', 'Customer', 'Inactive'];
export const INTENT_LEVELS = ['High', 'Medium', 'Low'];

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
