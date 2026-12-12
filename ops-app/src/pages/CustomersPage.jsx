// Customers: one row per policy (the policy holder is the customer in this
// dataset), with claim counts from the claims list.

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { UserRound, Search } from 'lucide-react'
import { Spinner, EmptyState } from '../components/ui'
import { listClaims } from '../services/claimService'
import { apiClient } from '../services/apiClient'
import { formatDate, formatINR } from '../utils/format'

export default function CustomersPage() {
  const [customers, setCustomers] = useState([])
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    Promise.all([
      apiClient.get('/api/policies'),
      listClaims({ limit: 500 }),
    ])
      .then(([policies, claimData]) => {
        if (cancelled) return
        setCustomers(Array.isArray(policies) ? policies : policies.policies)
        setClaims(claimData.claims)
      })
      .catch(() => { if (!cancelled) setError('Could not load customers. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const rows = useMemo(() => {
    const counts = new Map()
    for (const claim of claims) {
      counts.set(claim.policy_no, (counts.get(claim.policy_no) ?? 0) + 1)
    }
    return customers.map((policy) => ({
      policy,
      claimCount: counts.get(policy.policy_no) ?? 0,
    })).filter(({ policy }) => {
      const q = query.trim().toLowerCase()
      if (!q) return true
      return [policy.policy_no, policy.holder_first_name, policy.holder_last_name, policy.reg_no]
        .some((field) => String(field ?? '').toLowerCase().includes(q))
    })
  }, [customers, claims, query])

  if (loading) return <main className="ops-content"><Spinner /></main>

  return (
    <main className="ops-content">
      <div className="filter-bar">
        <label className="search-box">
          <Search size={16} aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, policy or vehicle…" aria-label="Search customers" />
        </label>
      </div>

      {error && <p className="error-note">{error}</p>}

      {rows.length === 0 ? (
        <div className="table-panel">
          <EmptyState icon={UserRound} title="No customers found">
            <p>No policy holders match the search.</p>
          </EmptyState>
        </div>
      ) : (
        <div className="table-panel">
          <div className="table-scroll desktop-only">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th><th>Policy</th><th>Vehicle</th><th>Cover until</th>
                  <th>IDV</th><th>Claims</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ policy, claimCount }) => (
                  <tr key={policy.policy_no}>
                    <td>{policy.holder_first_name}{policy.holder_last_name ? ` ${policy.holder_last_name}` : ''}</td>
                    <td>{policy.policy_no}</td>
                    <td>{policy.make_model} · {policy.reg_no}</td>
                    <td>{formatDate(policy.end_date)}</td>
                    <td>{formatINR(policy.idv_inr)}</td>
                    <td>
                      {claimCount > 0
                        ? <Link to={`/claims?policy_no=${policy.policy_no}`}>{claimCount}</Link>
                        : '0'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card-list" style={{ padding: '0.7rem' }}>
            {rows.map(({ policy, claimCount }) => (
              <div key={policy.policy_no} className="claim-card">
                <div className="claim-card-top">
                  <strong>{policy.holder_first_name} {policy.holder_last_name}</strong>
                  <span className="badge badge-info">{claimCount} claim{claimCount === 1 ? '' : 's'}</span>
                </div>
                <div className="claim-card-meta">
                  <span>{policy.policy_no}</span><span>·</span>
                  <span>{policy.make_model} · {policy.reg_no}</span><span>·</span>
                  <span>cover until {formatDate(policy.end_date)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  )
}
