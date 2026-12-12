// Ops claim API calls. All ops backend communication lives here.

import { apiClient } from './apiClient'

/**
 * List claims with filters.
 * @param {{status?: string, claimType?: string, policyNo?: string, limit?: number, offset?: number}} [filters]
 * @returns {Promise<{claims: object[], total: number}>}
 */
export function listClaims(filters = {}) {
  const params = new URLSearchParams()
  if (filters.status) params.set('status', filters.status)
  if (filters.claimType) params.set('claim_type', filters.claimType)
  if (filters.policyNo) params.set('policy_no', filters.policyNo)
  params.set('limit', String(filters.limit ?? 100))
  params.set('offset', String(filters.offset ?? 0))
  return apiClient.get(`/api/claims?${params.toString()}`)
}

/**
 * Full claim detail with all children.
 * @param {string} claimId
 */
export function getClaim(claimId) {
  return apiClient.get(`/api/claims/${encodeURIComponent(claimId)}`)
}

/**
 * Request an additional document from the customer (ops action).
 * @param {string} claimId
 * @param {string} docType - e.g. "fir"
 * @param {string} reason - why it's needed (customer-visible)
 */
export function requestDocument(claimId, docType, reason) {
  return apiClient.post(`/api/claims/${encodeURIComponent(claimId)}/document-requests`, {
    doc_type: docType,
    reason,
  })
}

/**
 * Change a claim's status with an audit note.
 * @param {string} claimId
 * @param {string} newStatus - ClaimStatus enum value
 * @param {string} [note]
 * @param {number} [expectedVersion] - optimistic concurrency guard (409 on stale)
 */
export function updateClaimStatus(claimId, newStatus, note, expectedVersion) {
  return apiClient.patch(`/api/claims/${encodeURIComponent(claimId)}/status`, {
    new_status: newStatus,
    note: note || null,
    expected_version: expectedVersion ?? null,
  })
}

/**
 * Append an internal note to the claim's audit trail.
 */
export function addClaimNote(claimId, note) {
  return apiClient.post(`/api/claims/${encodeURIComponent(claimId)}/notes`, {
    note,
    visibility: 'internal',
  })
}

/**
 * Verify or reject a submitted document.
 * @param {number} documentId
 * @param {'verified'|'rejected'} status
 * @param {string} [remarks] - required context when rejecting
 */
export function verifyDocument(documentId, status, remarks) {
  return apiClient.patch(`/api/documents/${documentId}`, {
    verification_status: status,
    remarks: remarks || null,
  })
}

/**
 * Document verification queue.
 * @param {{verificationStatus?: string, limit?: number}} [filters]
 * @returns {Promise<{documents: object[], total: number}>}
 */
export function listDocuments(filters = {}) {
  const params = new URLSearchParams()
  if (filters.verificationStatus) params.set('verification_status', filters.verificationStatus)
  params.set('limit', String(filters.limit ?? 100))
  return apiClient.get(`/api/documents?${params.toString()}`)
}

/** Absolute URL for a stored file. */
export function fileAbsoluteUrl(path) {
  const base = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'
  return `${base}${path}`
}
