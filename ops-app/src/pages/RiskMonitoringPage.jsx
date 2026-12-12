// Risk monitoring: declarations that trip the risk rules (Level 2 engine
// territory). Today the honest signals are the declaration flags themselves —
// no invented "risk scores".

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle } from 'lucide-react'
import { KpiCard, Spinner, EmptyState, StatusBadge } from '../components/ui'
import { listClaims } from '../services/claimService'
import { formatDate } from '../utils/format'

const FLAGS = [
  { key: 'alcohol_involved', label: 'Alcohol involved', severity: 'danger' },
  { key: 'commercial_use', label: 'Commercial use', severity: 'warn' },
  { key: 'driver_had_valid_licence', label: 'No valid licence', severity: 'danger', invert: true },
]

/** Evaluate one claim against the declaration flags. */
function flagsFor(claim) {
  return FLAGS
    .filter((flag) => (flag.invert ? claim[flag.key] === false : claim[flag.key] === true))
    .map((flag) => ({ ...flag, claim }))
}

export default function RiskMonitoringPage() {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listClaims({ limit: 500 })
      .then((data) => { if (!cancelled) setClaims(data.claims) })
      .catch(() => { if (!cancelled) setError('Could not load risk data. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const flagged = useMemo(
    () => claims.flatMap(flagsFor).sort((a) => (a.severity === 'danger' ? -1 : 1)),
    [claims],
  )
  const danger = flagged.filter((f) => f.severity === 'danger').length
  const warn = flagged.filter((f) => f.severity === 'warn').length

  if (loading) return <main className="ops-content"><Spinner /></main>

  return (
    <main className="ops-content">
      {error && <p className="error-note">{error}</p>}

      <div className="banner">
        <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
        <p style={{ margin: 0 }}>
          Declaration-based risk signals only. Automated triage and risk scoring arrive with the
          Level 2 rules engine — nothing here should be read as proof of fraud.
        </p>
      </div>

      <div className="kpi-grid">
        <KpiCard icon={AlertCircle} label="High-severity flags" value={danger} tone="danger" />
        <KpiCard icon={AlertCircle} label="Warnings" value={warn} tone="warn" />
        <KpiCard icon={AlertCircle} label="Claims scanned" value={claims.length} />
      </div>

      <div className="panel">
        <h2>Flagged declarations</h2>
        {flagged.length === 0 ? (
          <EmptyState icon={AlertCircle} title="No flags">
            <p>No claims carry risk-significant declarations right now.</p>
          </EmptyState>
        ) : (
          flagged.map(({ claim, label, severity }) => (
            <Link key={`${claim.claim_id}-${label}`} to={`/claims/${claim.claim_id}`}
              className="doc-row" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="grow">
                <p className="doc-title">{claim.claim_id} · {label}</p>
                <p className="event-meta">Policy {claim.policy_no} · incident {formatDate(claim.incident_date)}</p>
              </div>
              <span className={`badge badge-${severity}`}>{severity === 'danger' ? 'high' : 'medium'}</span>
              <StatusBadge status={claim.status} />
            </Link>
          ))
        )}
      </div>
    </main>
  )
}
