// Small shared UI pieces for the customer app.

import { Loader2 } from 'lucide-react'

export function Spinner({ label = 'Loading…' }) {
  return (
    <p className="empty-note loading-row" role="status">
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

export function ErrorNote({ children }) {
  if (!children) return null
  return <p className="error-note">{children}</p>
}

export function StatCard({ icon: Icon, label, value, tone = '' }) {
  return (
    <div className={'stat-card ' + tone}>
      {Icon && <Icon size={20} strokeWidth={2} aria-hidden="true" className="stat-icon" />}
      <div>
        <p className="stat-value">{value}</p>
        <p className="stat-label">{label}</p>
      </div>
    </div>
  )
}
