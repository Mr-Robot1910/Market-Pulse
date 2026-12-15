import apiClient from './client';

/**
 * Fetch paginated activities across accessible accounts.
 * @param {object} params
 */
export function getActivities(params = {}) {
  return apiClient.get('/activities', { params });
}

/**
 * Fetch paginated activity timeline for a specific company.
 * @param {string} companyId
 * @param {object} params
 */
export function getCompanyActivities(companyId, params = {}) {
  return apiClient.get(`/activities/company/${companyId}`, { params });
}

/**
 * Log or simulate an activity event for a company (authenticated).
 * @param {object} payload
 */
export function logCompanyActivity(payload) {
  return apiClient.post('/activities', payload);
}

/**
 * Trigger intent score recalculation for a company.
 * @param {string} companyId
 */
export function recalculateCompanyIntent(companyId) {
  return apiClient.post(`/activities/company/${companyId}/recalculate`);
}
