import apiClient from './client';

/**
 * Fetch paginated contacts with optional search, companyId, and isPrimary filters.
 * @param {object} params
 */
export function getContacts(params = {}) {
  return apiClient.get('/contacts', { params });
}

/**
 * Fetch a single contact by ID.
 * @param {string} id
 */
export function getContactById(id) {
  return apiClient.get(`/contacts/${id}`);
}

/**
 * Create a new contact linked to a company.
 * @param {object} payload
 */
export function createContact(payload) {
  return apiClient.post('/contacts', payload);
}

/**
 * Update an existing contact.
 * @param {string} id
 * @param {object} payload
 */
export function updateContact(id, payload) {
  return apiClient.patch(`/contacts/${id}`, payload);
}

/**
 * Delete a contact.
 * @param {string} id
 */
export function deleteContact(id) {
  return apiClient.delete(`/contacts/${id}`);
}
