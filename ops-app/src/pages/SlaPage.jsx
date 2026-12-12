// SLA monitoring: which claims are on track vs stalled. The claims table has
// reminders_sent / last_reminder_at — claims open without recent movement are
// the actionable set. (The automated SLA job itself is the Level 2 engine.)

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { KpiCard, Spinner, EmptyState, StatusBadge } from '../components/ui'
import { listClaims } from '../services/claimService'
import { formatDateTime, OPEN_STATUSES } from '../utils/format'

const WARNING_DAYS = 3   // open with no movement for 3+ days
const BREACH_DAYS = 7    // open with no movement for 7+ days

export default function SlaPage() {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listClaims({ limit: 500 })
      .then((data) => { if (!cancelled) setClaims(data.claims) })
      .catch(() => { if (!cancelled) setError('Could not load SLA data. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const rows = useMemo(() => {
    const now = Date.now()
    return claims
      .filter((claim) => OPEN_STATUSES.includes(claim.status))
      .map((claim) => {
        const ageMs = now - new Date(claim.status_updated_at).getTime()
        const ageDays = Math.floor(ageMs / 86_400_000)
        const state = ageDays >= BREACH_DAYS ? 'breached' : ageDays >= WARNING_DAYS ? 'warning' : 'on-track'
        return { claim, ageDays, state }
      })
      .sort((a, b) => b.ageDays - a.ageDays)
  }, [claims])

  const onTrack = rows.filter((r) => r.state === 'on-track').length
  const warning = rows.filter((r) => r.state === 'warning').length
  const breached = rows.filter((r) => r.state === 'breached').length

  if (loading) return <main className="ops-content"><Spinner /></main>

  return (
    <main className="ops-content">
      {error && <p className="error-note">{error}</p>}

      <div className="kpi-grid">
        <KpiCard icon={CheckCircle2} label="On track" value={onTrack} tone="success" />
        <KpiCard icon={Clock} label="Warning (3+ days idle)" value={warning} tone="warn" />
        <KpiCard icon={AlertTriangle} label="Breached (7+ days idle)" value={breached} tone="danger" />
        <KpiCard icon={Clock} label="Open claims" value={rows.length} />
      </div>

      <div className="panel">
        <h2>Open claims by idle time</h2>
        {rows.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Nothing open">
            <p>All claims are in a final state.</p>
          </EmptyState>
        ) : (
          rows.map(({ claim, ageDays, state }) => (
            <Link key={claim.claim_id} to={`/claims/${claim.claim_id}`} className="doc-row" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="grow">
                <p className="doc-title">{claim.claim_id} · {claim.claim_type}</p>
                <p className="event-meta">
                  Policy {claim.policy_no} · status since {formatDateTime(claim.status_updated_at)}
                  {claim.reminders_sent > 0 && ` · ${claim.reminders_sent} reminder(s) sent`}
                </p>
              </div>
              <span className={`badge badge-${state === 'breached' ? 'danger' : state === 'warning' ? 'warn' : 'success'}`}>
                {ageDays === 0 ? 'today' : `${ageDays}d idle`}
              </span>
              <StatusBadge status={claim.status} />
            </Link>
          ))
        )}
      </div>
    </main>
  )
}
