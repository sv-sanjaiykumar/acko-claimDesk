// Reports: claims by status/type/type-value aggregates computed from the
// claims list (no reporting API exists in the backend yet).

import { useEffect, useMemo, useState } from 'react'
import { Download, FileText } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie, Legend,
} from 'recharts'
import { Spinner, EmptyState, KpiCard } from '../components/ui'
import { listClaims } from '../services/claimService'
import { statusLabel, formatINR } from '../utils/format'

const TYPE_COLORS = { accident: '#2563eb', theft: '#7c3aed', flood: '#0ea5e9', glass: '#16a34a' }

export default function ReportsPage() {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listClaims({ limit: 500 })
      .then((data) => { if (!cancelled) setClaims(data.claims) })
      .catch(() => { if (!cancelled) setError('Could not load report data. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const byStatus = useMemo(() => {
    const map = new Map()
    for (const claim of claims) map.set(claim.status, (map.get(claim.status) ?? 0) + 1)
    return [...map.entries()].map(([status, count]) => ({ name: statusLabel(status), count, status }))
  }, [claims])

  const byType = useMemo(() => {
    const map = new Map()
    for (const claim of claims) map.set(claim.claim_type, (map.get(claim.claim_type) ?? 0) + 1)
    return [...map.entries()].map(([type, count]) => ({ name: type, count }))
  }, [claims])

  const avgPayout = useMemo(() => {
    const withPayout = claims.filter((c) => c.estimated_payable_inr != null)
    if (!withPayout.length) return null
    return withPayout.reduce((s, c) => s + Number(c.estimated_payable_inr), 0) / withPayout.length
  }, [claims])

  function exportCsv() {
    const header = 'claim_id,policy_no,claim_type,status,incident_date,estimated_payable_inr\n'
    const body = claims.map((c) =>
      [c.claim_id, c.policy_no, c.claim_type, c.status, c.incident_date, c.estimated_payable_inr ?? ''].join(','),
    ).join('\n')
    const blob = new Blob([header + body], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'claimdesk-claims.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  if (loading) return <main className="ops-content"><Spinner /></main>

  return (
    <main className="ops-content">
      {error && <p className="error-note">{error}</p>}

      <div className="kpi-grid">
        <KpiCard icon={FileText} label="Claims total" value={claims.length} />
        <KpiCard icon={FileText} label="Avg. est. payout" value={avgPayout == null ? '—' : formatINR(avgPayout)} tone="success" />
      </div>

      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h2 style={{ margin: 0 }}>Claims by status</h2>
          <button className="btn btn-small btn-secondary" onClick={exportCsv}>
            <Download size={14} strokeWidth={2} /> Export CSV
          </button>
        </div>
        {byStatus.length === 0 ? (
          <EmptyState icon={FileText} title="No data" />
        ) : (
          <div style={{ width: '100%', height: 240, marginTop: '0.5rem' }}>
            <ResponsiveContainer>
              <BarChart data={byStatus} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-18} textAnchor="end" height={58} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={44} fill="#2563eb" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Claims by type</h2>
        <div style={{ width: '100%', height: 240 }}>
          <ResponsiveContainer>
            <PieChart>
              <Pie data={byType} dataKey="count" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                {byType.map((row) => <Cell key={row.name} fill={TYPE_COLORS[row.name] ?? '#64748b'} />)}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </main>
  )
}
