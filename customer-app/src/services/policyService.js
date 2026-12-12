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
 * List policies. (Demo dataset: no customer accounts yet, so this returns all.)
 * @returns {Promise<{policies: object[]}>}
 */
export function listPolicies() {
  return apiClient.get('/api/policies').then((data) =>
    Array.isArray(data) ? { policies: data } : data,
  )
}
