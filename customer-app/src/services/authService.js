// Authentication API calls: register, login, current account.
// Only this service knows the /api/auth endpoints — components and other
// services never call them directly.

import { apiClient } from './apiClient'

const BASE = '/api/auth'

export function registerAccount({ full_name, email, password }) {
  return apiClient.post(`${BASE}/register`, { full_name, email, password })
}

export function loginAccount({ email, password }) {
  return apiClient.post(`${BASE}/login`, { email, password })
}

export function fetchCurrentUser() {
  return apiClient.get(`${BASE}/me`)
}

export const authService = {
  registerAccount,
  loginAccount,
  fetchCurrentUser,
}

export default authService
