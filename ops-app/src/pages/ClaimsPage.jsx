// Claims queue: search, filters, sorting, pagination. Table on desktop,
// cards on mobile.

import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { FileText, Search } from 'lucide-react'
import { Spinner, EmptyState, StatusBadge } from '../components/ui'
import { listClaims } from '../services/claimService'
import { formatDate, formatINR } from '../utils/format'

const STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'docs_pending', label: 'Docs pending' },
  { value: 'manual_review', label: 'Manual review' },
  { value: 'senior_review', label: 'Senior review' },
  { value: 'fast_track_approved', label: 'Fast-track approved' },
  { value: 'approved', label: 'Approved' },
  { value: 'settled', label: 'Settled' },
  { value: 'reject_recommended', label: 'Reject recommended' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'auto_closed', label: 'Auto-closed' },
]

const TYPE_FILTERS = [
  { value: '', label: 'All types' },
  { value: 'accident', label: 'Accident' },
  { value: 'theft', label: 'Theft' },
  { value: 'flood', label: 'Flood' },
  { value: 'glass', label: 'Glass' },
]

const PAGE_SIZE = 8

export default function ClaimsPage() {
  const [searchParams] = useSearchParams()
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [claimType, setClaimType] = useState('')
  const [policyNo, setPolicyNo] = useState(searchParams.get('policy_no') ?? '')
  const [sortDesc, setSortDesc] = useState(true)
  const [page, setPage] = useState(1)
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    listClaims({ limit: 500 })
      .then((data) => { if (!cancelled) setClaims(data.claims) })
      .catch(() => { if (!cancelled) setError('Could not load the claims queue. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rows = claims.filter((claim) => {
      if (status && claim.status !== status) return false
      if (claimType && claim.claim_type !== claimType) return false
      if (policyNo && claim.policy_no !== policyNo) return false
      if (!q) return true
      return [claim.claim_id, claim.policy_no, claim.claim_type]
        .some((field) => String(field).toLowerCase().includes(q))
    })
    rows.sort((a, b) => {
      const diff = new Date(a.status_updated_at) - new Date(b.status_updated_at)
      return sortDesc ? -diff : diff
    })
    return rows
  }, [claims, query, status, claimType, policyNo, sortDesc])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  useEffect(() => { setPage(1) }, [query, status, claimType, policyNo])

  return (
    <main className="ops-content">
      <div className="filter-bar">
        <label className="search-box">
          <Search size={16} aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search claim ID, policy no, type…"
            aria-label="Search claims"
          />
        </label>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status"
          style={{ maxWidth: 190 }}>
          {STATUS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
        <select value={claimType} onChange={(e) => setClaimType(e.target.value)} aria-label="Filter by type"
          style={{ maxWidth: 150 }}>
          {TYPE_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
        {policyNo && (
          <button className="chip active" onClick={() => setPolicyNo('')} title="Clear policy filter">
            policy {policyNo} ✕
          </button>
        )}
      </div>

      {error && <p className="error-note">{error}</p>}
      {loading && <Spinner label="Loading queue…" />}

      {!loading && filtered.length === 0 && (
        <div className="table-panel">
          <EmptyState icon={FileText} title="No claims match">
            <p>Adjust the search or filters, or reset the demo data from the sidebar.</p>
          </EmptyState>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <div className="table-panel">
          {/* Desktop table */}
          <div className="table-scroll desktop-only">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Claim</th>
                  <th>Policy</th>
                  <th>Type</th>
                  <th>Incident</th>
                  <th className="sortable" onClick={() => setSortDesc((v) => !v)} title="Toggle sort by last update">
                    Updated {sortDesc ? '↓' : '↑'}
                  </th>
                  <th>Payout</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {current.map((claim) => (
                  <tr key={claim.claim_id} className="row-click"
                    onClick={() => navigate(`/claims/${claim.claim_id}`)}>
                    <td><a href={`/claims/${claim.claim_id}`} onClick={(e) => e.preventDefault()}>{claim.claim_id}</a></td>
                    <td>{claim.policy_no}</td>
                    <td>{claim.claim_type}</td>
                    <td>{formatDate(claim.incident_date)}</td>
                    <td>{formatDate(claim.status_updated_at)}</td>
                    <td>{formatINR(claim.estimated_payable_inr)}</td>
                    <td><StatusBadge status={claim.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="card-list" style={{ padding: '0.7rem' }}>
            {current.map((claim) => (
              <Link key={claim.claim_id} to={`/claims/${claim.claim_id}`} className="claim-card">
                <div className="claim-card-top">
                  <strong>{claim.claim_id}</strong>
                  <StatusBadge status={claim.status} />
                </div>
                <div className="claim-card-meta">
                  <span>{claim.claim_type}</span>
                  <span>·</span><span>{claim.policy_no}</span>
                  <span>·</span><span>incident {formatDate(claim.incident_date)}</span>
                  <span>·</span><span>{formatINR(claim.estimated_payable_inr)}</span>
                </div>
              </Link>
            ))}
          </div>

          <div className="table-foot">
            <span>{filtered.length} claim{filtered.length === 1 ? '' : 's'} · page {page} of {pageCount}</span>
            <div className="pager">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>‹</button>
              {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                <button key={n} className={n === page ? 'current' : ''} onClick={() => setPage(n)}>{n}</button>
              ))}
              <button onClick={() => setPage((p) => Math.min(pageCount, p + 1))} disabled={page === pageCount}>›</button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
