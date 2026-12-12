// My Claims: searchable, filterable list. Table on desktop, cards on mobile.

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FileText, Search, ChevronRight } from 'lucide-react'
import StatusBadge from '../components/StatusBadge'
import { EmptyState, Spinner, ErrorNote } from '../components/ui'
import { listClaims } from '../services/claimService'
import { useDemoIdentity } from '../context/DemoUserContext'
import { formatDate, formatINR } from '../utils/format'

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'docs_pending', label: 'Docs pending' },
  { value: 'manual_review', label: 'In review' },
  { value: 'senior_review', label: 'Senior review' },
  { value: 'approved', label: 'Approved' },
  { value: 'settled', label: 'Settled' },
  { value: 'rejected', label: 'Rejected' },
]

export default function ClaimsListPage() {
  const [searchParams] = useSearchParams()
  const { user } = useDemoIdentity()
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState(searchParams.get('status') ?? '')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    // Only this customer's claims (backend scopes via their policies).
    listClaims({ limit: 200, userId: user?.user_id })
      .then((data) => { if (!cancelled) setClaims(data.claims) })
      .catch(() => { if (!cancelled) setError('Could not load claims. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user?.user_id])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return claims.filter((claim) => {
      if (status && claim.status !== status) return false
      if (!q) return true
      return [claim.claim_id, claim.policy_no, claim.claim_type, claim.incident_date]
        .some((field) => String(field).toLowerCase().includes(q))
    })
  }, [claims, query, status])

  return (
    <main className="page">
      <div className="page-head">
        <h1>My claims</h1>
        <Link to="/claims/new" className="btn btn-primary">File a claim</Link>
      </div>

      <div className="filter-bar">
        <label className="search-box">
          <Search size={16} aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by claim ID, policy or type"
            aria-label="Search claims"
          />
        </label>
        <div className="chip-row" role="tablist" aria-label="Status filter">
          {FILTERS.map((filter) => (
            <button
              key={filter.value}
              className={'chip' + (status === filter.value ? ' active' : '')}
              onClick={() => setStatus(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && filtered.length === 0 && (
        <EmptyState icon={FileText} title="No claims match">
          <p>Try a different search or filter{status ? ', or clear the status filter' : ''}.</p>
        </EmptyState>
      )}

      {/* Desktop table */}
      {!loading && filtered.length > 0 && (
        <div className="table-wrap desktop-only">
          <table className="data-table">
            <thead>
              <tr>
                <th>Claim</th><th>Type</th><th>Incident</th><th>Status</th>
                <th>Payout</th><th>Updated</th><th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((claim) => (
                <tr key={claim.claim_id}>
                  <td><Link className="text-link" to={`/claims/${claim.claim_id}`}>{claim.claim_id}</Link></td>
                  <td>{claim.claim_type}</td>
                  <td>{formatDate(claim.incident_date)}</td>
                  <td><StatusBadge status={claim.status} /></td>
                  <td>{formatINR(claim.estimated_payable_inr)}</td>
                  <td>{formatDate(claim.status_updated_at)}</td>
                  <td><Link className="icon-btn" to={`/claims/${claim.claim_id}`} aria-label={`Open ${claim.claim_id}`}>
                    <ChevronRight size={16} />
                  </Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Mobile cards */}
      {!loading && filtered.length > 0 && (
        <ul className="row-list mobile-only">
          {filtered.map((claim) => (
            <li key={claim.claim_id}>
              <Link to={`/claims/${claim.claim_id}`} className="row-item">
                <div>
                  <p className="row-title">{claim.claim_id} · {claim.claim_type}</p>
                  <p className="hint">Incident {formatDate(claim.incident_date)} · {formatINR(claim.estimated_payable_inr)}</p>
                </div>
                <StatusBadge status={claim.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
