// Ops dashboard: real KPIs from the claims list + a status distribution chart.

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FileText, Inbox, SearchCheck, CheckCircle2, AlertTriangle,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from 'recharts'
import { KpiCard, Spinner, EmptyState, StatusBadge } from '../components/ui'
import { listClaims } from '../services/claimService'
import { formatDateTime } from '../utils/format'

const STATUS_BUCKETS = [
  { key: 'docs_pending', label: 'Docs pending', color: '#d97706' },
  { key: 'manual_review', label: 'Manual review', color: '#2563eb' },
  { key: 'senior_review', label: 'Senior review', color: '#7c3aed' },
  { key: 'fast_track_approved', label: 'Fast-tracked', color: '#0ea5e9' },
  { key: 'approved', label: 'Approved', color: '#16a34a' },
  { key: 'settled', label: 'Settled', color: '#15803d' },
  { key: 'rejected', label: 'Rejected', color: '#dc2626' },
  { key: 'auto_closed', label: 'Auto-closed', color: '#64748b' },
]

const OPEN_STATUSES = ['docs_pending', 'manual_review', 'senior_review', 'customer_confirmation_pending']

export default function DashboardPage() {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listClaims({ limit: 500 })
      .then((data) => { if (!cancelled) setClaims(data.claims) })
      .catch(() => { if (!cancelled) setError('Could not load dashboard data. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const counts = useMemo(() => {
    const byStatus = Object.fromEntries(STATUS_BUCKETS.map((b) => [b.key, 0]))
    for (const claim of claims) {
      if (claim.status in byStatus) byStatus[claim.status] += 1
      else if (claim.status === 'customer_confirmation_pending') byStatus.docs_pending += 0 // not bucketed
    }
    const chartData = STATUS_BUCKETS
      .map((b) => ({ name: b.label, count: byStatus[b.key], color: b.color }))
      .filter((row) => row.count > 0)
    return {
      total: claims.length,
      newClaims: byStatus.docs_pending,
      inReview: (byStatus.manual_review ?? 0) + (byStatus.senior_review ?? 0),
      approved: (byStatus.approved ?? 0) + (byStatus.settled ?? 0) + (byStatus.fast_track_approved ?? 0),
      rejected: (byStatus.rejected ?? 0) + (byStatus.auto_closed ?? 0),
      open: claims.filter((c) => OPEN_STATUSES.includes(c.status)).length,
      chartData,
    }
  }, [claims])

  const recent = useMemo(
    () => [...claims].sort((a, b) => new Date(b.status_updated_at) - new Date(a.status_updated_at)).slice(0, 6),
    [claims],
  )

  if (loading) return <main className="ops-content"><Spinner /></main>

  return (
    <main className="ops-content">
      {error && <p className="error-note">{error}</p>}

      <div className="kpi-grid">
        <KpiCard icon={FileText} label="Total claims" value={counts.total} />
        <KpiCard icon={Inbox} label="Docs pending" value={counts.newClaims} tone="warn" />
        <KpiCard icon={SearchCheck} label="In review" value={counts.inReview} />
        <KpiCard icon={CheckCircle2} label="Approved / settled" value={counts.approved} tone="success" />
      </div>

      <div className="panel">
        <h2>Status distribution</h2>
        {counts.chartData.length === 0 ? (
          <EmptyState icon={FileText} title="No claims yet">
            <p>File a claim in the customer app or reset the demo data.</p>
          </EmptyState>
        ) : (
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={counts.chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-18}
                  textAnchor="end" height={58} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={44}>
                  {counts.chartData.map((row) => (
                    <Cell key={row.name} fill={row.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>Latest activity</h2>
          <Link to="/claims" className="btn btn-small btn-ghost">All claims</Link>
        </div>
        {recent.length === 0 ? (
          <EmptyState icon={AlertTriangle} title="Nothing here yet" />
        ) : (
          <div style={{ marginTop: '0.5rem' }}>
            {recent.map((claim) => (
              <Link key={claim.claim_id} to={`/claims/${claim.claim_id}`} className="doc-row" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="grow">
                  <p className="doc-title">{claim.claim_id} · {claim.claim_type}</p>
                  <p className="event-meta">Policy {claim.policy_no} · updated {formatDateTime(claim.status_updated_at)}</p>
                </div>
                <StatusBadge status={claim.status} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
