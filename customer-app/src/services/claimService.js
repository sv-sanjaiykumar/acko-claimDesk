// Claim API calls — filing, tracking and photo uploads.

import { apiClient } from './apiClient'

/**
 * File a new claim. Payload matches the backend's ClaimCreate schema.
 * @param {object} claimData
 * @returns {Promise<{claim_id: string, status: string, missing_documents: string[], message: string}>}
 */
export function createClaim(claimData) {
  return apiClient.post('/api/claims', claimData)
}

/**
 * Get full claim detail (status, documents, photos, timeline).
 * @param {string} claimId - public claim id, e.g. "CL-0117"
 */
export function getClaim(claimId) {
  return apiClient.get(`/api/claims/${encodeURIComponent(claimId)}`)
}

/**
 * List claims, e.g. all claims filed by one customer or against one policy.
 * @param {{policyNo?: string, userId?: number}} [filters]
 * @returns {Promise<{claims: object[], total: number}>}
 */
export function listClaims(filters = {}) {
  const params = new URLSearchParams()
  if (filters.policyNo) params.set('policy_no', filters.policyNo)
  if (filters.userId != null) params.set('user_id', String(filters.userId))
  const query = params.toString()
  return apiClient.get(`/api/claims${query ? `?${query}` : ''}`)
}

/**
 * Upload a damage photo for a claim.
 * @param {string} claimId
 * @param {File} file
 * @returns {Promise<{claim_id: string, file_name: string, url: string}>}
 */
export function uploadPhoto(claimId, file) {
  const formData = new FormData()
  formData.append('file', file)
  return apiClient.upload(`/api/claims/${encodeURIComponent(claimId)}/photos`, formData)
}

/**
 * Upload a required document AFTER filing (e.g. the repair estimate the
 * customer didn't have yet). PHOTOS is handled by uploadPhoto instead.
 * @param {string} claimId
 * @param {string} docType - e.g. "DRIVING_LICENCE"
 * @param {File} file
 */
export function uploadDocument(claimId, docType, file) {
  const formData = new FormData()
  formData.append('doc_type', docType)
  formData.append('file', file)
  return apiClient.upload(`/api/claims/${encodeURIComponent(claimId)}/documents`, formData)
}

/**
 * Update editable claim fields (description, garage, declarations).
 * @param {string} claimId
 * @param {object} patch - {description?, garage_id?, declarations?}
 * @returns {Promise<object>} updated claim detail
 */
export function updateClaim(claimId, patch) {
  return apiClient.patch(`/api/claims/${encodeURIComponent(claimId)}`, patch)
}

/**
 * Add repair estimate lines AFTER filing (missing details the customer
 * didn't have yet). Lines use the kit shape {item, part_type, amount_inr}.
 * @param {string} claimId
 * @param {Array<{item: string, part_type?: string, amount_inr: number}>} lines
 * @returns {Promise<object>} updated claim detail
 */
export function addEstimateLines(claimId, lines) {
  return apiClient.post(`/api/claims/${encodeURIComponent(claimId)}/estimate`, {
    estimate: lines,
  })
}

/**
 * Absolute URL for a photo stored by the backend.
 * @param {string} photoUrl - backend-relative path, e.g. "/uploads/claims/CL-0117/x.jpg"
 */
export function photoAbsoluteUrl(photoUrl) {
  const base = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'
  return `${base}${photoUrl}`
}
