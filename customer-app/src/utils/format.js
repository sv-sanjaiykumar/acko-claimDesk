// Shared formatting helpers for the customer app.

const STATUS_LABELS = {
  docs_pending: 'Documents pending',
  manual_review: 'Under review',
  senior_review: 'Senior review',
  fast_track_approved: 'Fast-track approved',
  approved: 'Approved',
  settled: 'Settled',
  customer_confirmation_pending: 'Your confirmation needed',
  reject_recommended: 'Rejection recommended',
  rejected: 'Rejected',
  auto_closed: 'Auto-closed',
}

export function statusLabel(status) {
  return STATUS_LABELS[status] ?? status?.replaceAll('_', ' ') ?? ''
}

export function formatINR(value) {
  if (value == null) return '—'
  return `₹${Number(value).toLocaleString('en-IN')}`
}

export function formatDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

/** Statuses grouped for dashboard cards. */
export const ACTIVE_STATUSES = ['docs_pending', 'manual_review', 'senior_review',
  'customer_confirmation_pending', 'reject_recommended']
export const CLOSED_STATUSES = ['settled', 'approved', 'fast_track_approved', 'rejected', 'auto_closed']
