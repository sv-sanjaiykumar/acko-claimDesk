// Automation API calls (triage, fast-track, payout, SLA, rules).
// All ops automation backend communication lives here.

import { apiClient } from './apiClient'

/** Run the deterministic triage engine for a claim (ops). */
export function evaluateClaim(claimId) {
  return apiClient.post(`/api/automation/claims/${encodeURIComponent(claimId)}/evaluate`, {})
}

/** Latest triage result for a claim (ops). */
export function getTriageResult(claimId) {
  return apiClient.get(`/api/automation/claims/${encodeURIComponent(claimId)}/result`)
}

/** Fast-track queue: claims recommended for expedited handling. */
export function getFastTrackQueue() {
  return apiClient.get('/api/automation/fast-track/queue')
}

/** Ops confirms fast-track approval for a claim. */
export function confirmFastTrack(claimId, expectedVersion) {
  return apiClient.post(`/api/automation/claims/${encodeURIComponent(claimId)}/fast-track`,
    { expected_version: expectedVersion })
}

/** Recompute the payout estimate (ops). */
export function recalculatePayout(claimId) {
  return apiClient.post(`/api/automation/claims/${encodeURIComponent(claimId)}/recalculate-payout`, {})
}

/** Latest payout calculation. */
export function getPayout(claimId) {
  return apiClient.get(`/api/automation/claims/${encodeURIComponent(claimId)}/payout`)
}

/** SLA overview: all clocks with states. */
export function getSlaOverview() {
  return apiClient.get('/api/automation/sla/overview')
}

/** SLA breaches only. */
export function getSlaBreaches() {
  return apiClient.get('/api/automation/sla/breaches')
}

/** The active, versioned automation ruleset. */
export function getAutomationRules() {
  return apiClient.get('/api/automation/rules')
}

/** Automation dashboard KPIs. */
export function getAutomationDashboard() {
  return apiClient.get('/api/automation/dashboard')
}

/** Decision audit trail for one claim. */
export function getDecisionHistory(claimId) {
  return apiClient.get(`/api/automation/decisions/${encodeURIComponent(claimId)}`)
}
