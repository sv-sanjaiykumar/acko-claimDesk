// Garage API calls.

import { apiClient } from './apiClient'

/**
 * List garages for the picker, optionally filtered.
 * @param {{city?: string, networkOnly?: boolean}} [filters]
 * @returns {Promise<{garages: object[], total: number}>}
 */
export function listGarages(filters = {}) {
  const params = new URLSearchParams()
  if (filters.city) params.set('city', filters.city)
  if (filters.networkOnly !== undefined) params.set('network_only', String(filters.networkOnly))
  const query = params.toString()
  return apiClient.get(`/api/garages${query ? `?${query}` : ''}`)
}
