// Customer dashboard: policy context, claim stats, quick actions, recent claims.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FilePlus2, MapPin, FileText, Activity, CheckCircle2, Clock, Car,
} from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import { EmptyState, Spinner, StatCard, ErrorNote } from '../components/ui'
import { listClaims } from '../services/claimService'
import { listPolicies } from '../services/policyService'
import { useDemoIdentity } from '../context/DemoUserContext'
import { ACTIVE_STATUSES, CLOSED_STATUSES, formatDate } from '../utils/format'

const POLICY_KEY = 'claimdesk:policy_no'

export default function DashboardPage() {
  const [policyNo, setPolicyNo] = useState(() => localStorage.getItem(POLICY_KEY))
  const { user } = useDemoIdentity()
  const [claims, setClaims] = useState([])
  const [policy, setPolicy] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      // This customer's claims; keep the stored-policy drill-down if set.
      listClaims({ ...(policyNo ? { policyNo } : {}), userId: user?.user_id }),
      listPolicies({ userId: user?.user_id }).catch(() => ({ policies: [] })),
    ])
      .then(([claimData, policyData]) => {
        if (cancelled) return
        setClaims(claimData.claims)
        setPolicy(policyData.policies.find((p) => p.policy_no === policyNo) ?? null)
      })
      .catch(() => { if (!cancelled) setError('Could not load your dashboard. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [policyNo, user?.user_id])

  const active = claims.filter((c) => ACTIVE_STATUSES.includes(c.status))
  const closed = claims.filter((c) => CLOSED_STATUSES.includes(c.status))
  const awaitingDocs = claims.filter((c) => c.status === 'docs_pending')
  const recent = claims.slice(0, 5)

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          {policy && (
            <p className="hint">
              {policy.holder_first_name} · {policy.make_model} · {policy.reg_no}
            </p>
          )}
        </div>
        <Link to="/claims/new" className="btn btn-primary">
          <FilePlus2 size={17} strokeWidth={2} /> File a claim
        </Link>
      </div>

      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && !policyNo && (
        <div className="banner">
          <Car size={20} strokeWidth={2} aria-hidden="true" />
          <div>
            <p><strong>Add your policy to personalise this dashboard.</strong></p>
            <p className="hint">
              Open <Link to="/vehicles">Vehicles</Link> and pick your policy, or just file a claim.
            </p>
          </div>
        </div>
      )}

      {!loading && (
        <>
          <div className="stat-grid">
            <StatCard icon={FileText} label="Total claims" value={claims.length} />
            <StatCard icon={Activity} label="Active claims" value={active.length} tone="tone-info" />
            <StatCard icon={CheckCircle2} label="Completed" value={closed.length} tone="tone-success" />
            <StatCard icon={Clock} label="Awaiting documents" value={awaitingDocs.length} tone="tone-warn" />
          </div>

          <section className="card">
            <div className="section-head">
              <h2>Recent claims</h2>
              <Link to="/claims" className="text-link">View all</Link>
            </div>
            {recent.length === 0 ? (
              <EmptyState icon={FileText} title="No claims yet">
                <p>When something happens to your car, file a claim and track it here.</p>
                <Link to="/claims/new" className="btn btn-primary">File your first claim</Link>
              </EmptyState>
            ) : (
              <ul className="row-list">
                {recent.map((claim) => (
                  <li key={claim.claim_id}>
                    <Link to={`/claims/${claim.claim_id}`} className="row-item">
                      <div>
                        <p className="row-title">{claim.claim_id} · {claim.claim_type}</p>
                        <p className="hint">Incident {formatDate(claim.incident_date)}</p>
                      </div>
                      <StatusBadge status={claim.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {awaitingDocs.length > 0 && (
            <section className="card">
              <h2>Action needed</h2>
              <ul className="row-list">
                {awaitingDocs.map((claim) => (
                  <li key={claim.claim_id}>
                    <Link to={`/claims/${claim.claim_id}`} className="row-item">
                      <div>
                        <p className="row-title">{claim.claim_id}</p>
                        <p className="hint">Documents are pending — upload them to keep things moving.</p>
                      </div>
                      <MapPin size={18} className="muted-icon" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  )
}
