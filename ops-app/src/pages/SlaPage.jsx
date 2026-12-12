// SLA Dashboard: real-time SLA clocks from the automation engine (sla_tracking
// table). Warnings/breaches are raised by the backend monitor job; this page
// shows pending time remaining, breaches and escalation state.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Clock, AlertTriangle, CheckCircle2, Timer } from 'lucide-react'
import { KpiCard, Spinner, EmptyState } from '../components/ui'
import { getSlaOverview } from '../services/automationService'
import { formatDateTime } from '../utils/format'

function remainingLabel(hours) {
  if (hours == null) return '—'
  if (hours <= 0) return 'overdue'
  if (hours < 1) return `${Math.round(hours * 60)}m left`
  if (hours < 48) return `${Math.round(hours)}h left`
  return `${Math.round(hours / 24)}d left`
}

export default function SlaPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    getSlaOverview()
      .then((d) => { if (!cancelled) setData(d) })
      .catch(() => { if (!cancelled) setError('Could not load SLA data. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  if (loading) return <main className="ops-content"><Spinner /></main>

  const counts = data?.counts ?? {}
  const rows = data?.rows ?? []

  return (
    <main className="ops-content">
      {error && <p className="error-note">{error}</p>}

      <div className="kpi-grid">
        <KpiCard icon={Timer} label="Pending" value={counts.pending ?? 0} />
        <KpiCard icon={Clock} label="Approaching deadline" value={counts.warning ?? 0} tone="warn" />
        <KpiCard icon={AlertTriangle} label="Breached" value={counts.breached ?? 0}
                 tone={(counts.breached ?? 0) > 0 ? 'danger' : ''} />
        <KpiCard icon={CheckCircle2} label="Completed" value={counts.completed ?? 0} tone="success" />
      </div>

      <div className="panel">
        <h2>SLA clocks</h2>
        <p className="event-meta">
          Targets: {Object.entries(data?.targets_hours ?? {})
            .map(([stage, h]) => `${stage.replace(/_/g, ' ')} ${h}h`).join(' · ')}
        </p>
        {rows.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No SLA clocks">
            <p>Clocks start when a claim enters a workflow stage.</p>
          </EmptyState>
        ) : (
          rows.map((row) => (
            <Link key={row.id} to={`/claims/${row.claim_id}`}
                  className="doc-row" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="grow">
                <p className="doc-title">{row.claim_id} · {row.stage.replace(/_/g, ' ')}</p>
                <p className="event-meta">
                  started {formatDateTime(row.started_at)} · deadline {formatDateTime(row.deadline_at)}
                  {row.escalated_at && ` · escalated ${formatDateTime(row.escalated_at)}`}
                </p>
              </div>
              <span className={`badge badge-${row.sla_state === 'breached' ? 'danger' : row.sla_state === 'warning' ? 'warn' : row.sla_state === 'completed' ? 'muted' : 'success'}`}>
                {row.sla_state === 'completed' ? 'done' : remainingLabel(row.remaining_hours)}
              </span>
            </Link>
          ))
        )}
      </div>
    </main>
  )
}
