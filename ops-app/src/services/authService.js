// Authentication API calls for the ops portal: login and current account.
// Registration happens on the customer portal / via seed — ops accounts are
// provisioned (seeded ops@claimdesk.dev) rather than self-serve here.

import { apiClient } from './apiClient'

const BASE = '/api/auth'

export function loginAccount({ email, password }) {
  return apiClient.post(`${BASE}/login`, { email, password })
}

export function fetchCurrentUser() {
  return apiClient.get(`${BASE}/me`)
}

export const authService = { loginAccount, fetchCurrentUser }

export default authService
