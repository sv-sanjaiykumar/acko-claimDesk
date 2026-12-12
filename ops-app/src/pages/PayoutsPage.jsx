// Payout management: estimated vs approved amounts from the claims list.
// Payment release is not supported by the backend, so none is offered.

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wallet } from 'lucide-react'
import { Spinner, EmptyState, StatusBadge, KpiCard } from '../components/ui'
import { listClaims } from '../services/claimService'
import { formatINR, formatDate } from '../utils/format'

const PAYOUT_STATUSES = ['approved', 'settled', 'fast_track_approved']

export default function PayoutsPage() {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listClaims({ limit: 500 })
      .then((data) => { if (!cancelled) setClaims(data.claims) })
      .catch(() => { if (!cancelled) setError('Could not load payouts. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const rows = useMemo(
    () => claims
      .filter((c) => c.estimated_payable_inr != null)
      .sort((a, b) => (b.estimated_payable_inr ?? 0) - (a.estimated_payable_inr ?? 0)),
    [claims],
  )
  const totalApproved = rows
    .filter((c) => PAYOUT_STATUSES.includes(c.status))
    .reduce((sum, c) => sum + Number(c.estimated_payable_inr), 0)
  const pendingValue = rows
    .filter((c) => !PAYOUT_STATUSES.includes(c.status))
    .reduce((sum, c) => sum + Number(c.estimated_payable_inr), 0)

  if (loading) return <main className="ops-content"><Spinner /></main>

  return (
    <main className="ops-content">
      {error && <p className="error-note">{error}</p>}

      <div className="kpi-grid">
        <KpiCard icon={Wallet} label="Approved value" value={formatINR(totalApproved)} tone="success" />
        <KpiCard icon={Wallet} label="Pending decisions" value={formatINR(pendingValue)} tone="warn" />
        <KpiCard icon={Wallet} label="Claims with estimates" value={rows.length} />
      </div>

      <div className="table-panel">
        {rows.length === 0 ? (
          <EmptyState icon={Wallet} title="No payout estimates">
            <p>Estimates appear once claims are processed. Level 1 claims keep them empty by design.</p>
          </EmptyState>
        ) : (
          <>
            <div className="table-scroll desktop-only">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Claim</th><th>Policy</th><th>Repair est.</th><th>Est. payable</th>
                    <th>Status</th><th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((claim) => (
                    <tr key={claim.claim_id} className="row-click">
                      <td><Link to={`/claims/${claim.claim_id}`}>{claim.claim_id}</Link></td>
                      <td>{claim.policy_no}</td>
                      <td>{formatINR(claim.estimated_repair_inr)}</td>
                      <td><strong>{formatINR(claim.estimated_payable_inr)}</strong></td>
                      <td><StatusBadge status={claim.status} /></td>
                      <td>{formatDate(claim.status_updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card-list" style={{ padding: '0.7rem' }}>
              {rows.map((claim) => (
                <Link key={claim.claim_id} to={`/claims/${claim.claim_id}`} className="claim-card">
                  <div className="claim-card-top">
                    <strong>{claim.claim_id}</strong>
                    <StatusBadge status={claim.status} />
                  </div>
                  <div className="claim-card-meta">
                    <span>Est. payable <strong>{formatINR(claim.estimated_payable_inr)}</strong></span>
                    <span>· repair {formatINR(claim.estimated_repair_inr)}</span>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
