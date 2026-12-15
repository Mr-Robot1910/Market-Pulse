import apiClient from './client';

/**
 * Fetch paginated companies with optional search, filters, and sorting.
 * @param {object} params
 */
export function getCompanies(params = {}) {
  return apiClient.get('/companies', { params });
}

/**
 * Fetch a single company by ID.
 * @param {string} id
 */
export function getCompanyById(id) {
  return apiClient.get(`/companies/${id}`);
}

/**
 * Create a new target company (Admin & SalesManager).
 * @param {object} payload
 */
export function createCompany(payload) {
  return apiClient.post('/companies', payload);
}

/**
 * Update an existing company (Admin & SalesManager).
 * @param {string} id
 * @param {object} payload
 */
export function updateCompany(id, payload) {
  return apiClient.patch(`/companies/${id}`, payload);
}

/**
 * Soft-archive a company (Admin & SalesManager).
 * @param {string} id
 */
export function archiveCompany(id) {
  return apiClient.delete(`/companies/${id}`);
}

/**
 * Fetch active team members eligible for company ownership assignment (Admin & SalesManager).
 */
export function getCompanyAssignees() {
  return apiClient.get('/users/assignees');
}
