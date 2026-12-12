// Policy API calls. Components never call the backend directly.

import { apiClient } from './apiClient'

/**
 * Validate a policy number + vehicle registration pair (filing step 1).
 * @returns {Promise<object>} policy summary
 */
export function lookupPolicy(policyNo, regNo) {
  return apiClient.get(
    `/api/policies/lookup?policy_no=${encodeURIComponent(policyNo)}&reg_no=${encodeURIComponent(regNo)}`,
  )
}

/**
 * List policies, optionally scoped to one customer account.
 * @param {{userId?: number}} [filters]
 * @returns {Promise<{policies: object[]}>}
 */
export function listPolicies({ userId } = {}) {
  const query = userId != null ? `?user_id=${encodeURIComponent(userId)}` : ''
  return apiClient.get(`/api/policies${query}`).then((data) =>
    Array.isArray(data) ? { policies: data } : data,
  )
}
