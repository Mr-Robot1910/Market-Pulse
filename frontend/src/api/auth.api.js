import apiClient from './client';

/**
 * Extract a clear user-facing error message from an Axios/API error response.
 * @param {unknown} error
 * @param {string} fallbackMessage
 * @returns {string}
 */
export function extractApiErrorMessage(error, fallbackMessage = 'Something went wrong. Please try again.') {
  const data = error?.response?.data;
  if (Array.isArray(data?.details) && data.details.length > 0 && data.details[0]?.message) {
    return data.details[0].message;
  }
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message;
  }
  if (error?.code === 'ECONNABORTED') {
    return 'Request timed out. Please try again.';
  }
  if (!error?.response) {
    return 'Unable to reach the server. Please check that the API is running.';
  }
  return fallbackMessage;
}

/**
 * Authenticate an existing user via POST /api/auth/login.
 * @param {{ email: string, password: string }} credentials
 */
export function loginUser(credentials) {
  return apiClient.post('/auth/login', credentials);
}

/**
 * Register a new user via POST /api/auth/register.
 * @param {{ name: string, email: string, phone?: string, password: string }} payload
 */
export function registerUser(payload) {
  return apiClient.post('/auth/register', payload);
}
