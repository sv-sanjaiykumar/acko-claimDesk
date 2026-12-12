// Coloured pill for a claim status. Status values come from the backend enum.

const LABELS = {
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

const TONES = {
  docs_pending: 'warn',
  manual_review: 'info',
  senior_review: 'info',
  fast_track_approved: 'success',
  approved: 'success',
  settled: 'success',
  customer_confirmation_pending: 'warn',
  reject_recommended: 'danger',
  rejected: 'danger',
  auto_closed: 'muted',
}

export default function StatusBadge({ status }) {
  const tone = TONES[status] ?? 'muted'
  return <span className={`badge badge-${tone}`}>{LABELS[status] ?? status}</span>
}
