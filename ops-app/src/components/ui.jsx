// Shared UI pieces for the ops portal.

import { useEffect } from 'react'
import { Loader2 } from 'lucide-react'

const STATUS_LABELS = {
  docs_pending: 'Docs pending',
  manual_review: 'Manual review',
  senior_review: 'Senior review',
  fast_track_approved: 'Fast-track approved',
  approved: 'Approved',
  settled: 'Settled',
  customer_confirmation_pending: 'Customer confirmation',
  reject_recommended: 'Reject recommended',
  rejected: 'Rejected',
  auto_closed: 'Auto-closed',
}

const STATUS_TONES = {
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

export function StatusBadge({ status }) {
  const tone = STATUS_TONES[status] ?? 'muted'
  return <span className={`badge badge-${tone}`}>{STATUS_LABELS[status] ?? status}</span>
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <p className="loading-row" role="status">
      <Loader2 size={16} className="spin" aria-hidden="true" /> {label}
    </p>
  )
}

export function EmptyState({ icon: Icon, title, children }) {
  return (
    <div className="empty-state">
      {Icon && <Icon size={34} strokeWidth={1.6} aria-hidden="true" />}
      <h3>{title}</h3>
      <div className="empty-body">{children}</div>
    </div>
  )
}

export function KpiCard({ icon: Icon, label, value, tone = '' }) {
  return (
    <div className={`kpi ${tone}`}>
      <span className="kpi-icon"><Icon size={19} strokeWidth={2} aria-hidden="true" /></span>
      <div>
        <p className="kpi-value">{value}</p>
        <p className="kpi-label">{label}</p>
      </div>
    </div>
  )
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    function onKey(event) { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  )
}

export function ModalWithAction({ title, onClose, children, actionLabel, onAction, busy, danger }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onAction}
            disabled={busy}
          >
            {busy && <Loader2 size={14} className="spin" aria-hidden="true" />}
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
