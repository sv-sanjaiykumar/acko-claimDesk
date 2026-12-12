// My Policies: full coverage details per policy.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ScrollText } from 'lucide-react'
import { EmptyState, Spinner, ErrorNote } from '../components/ui'
import { listPolicies } from '../services/policyService'
import { formatDate, formatINR } from '../utils/format'

export default function PoliciesPage() {
  const [policies, setPolicies] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    listPolicies()
      .then((data) => { if (!cancelled) setPolicies(data.policies) })
      .catch(() => { if (!cancelled) setError('Could not load policies. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  return (
    <main className="page">
      <h1>My policies</h1>
      <p className="hint">Coverage details for every policy in the demo dataset.</p>

      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && policies.length === 0 && (
        <EmptyState icon={ScrollText} title="No policies found">
          <p>Try resetting the demo data from the ops app.</p>
        </EmptyState>
      )}

      {policies.map((policy) => (
        <section key={policy.policy_no} className="card">
          <div className="section-head">
            <h2>{policy.policy_no}</h2>
            <span className={'badge ' + (new Date(policy.end_date) < new Date() ? 'badge-muted' : 'badge-success')}>
              {new Date(policy.end_date) < new Date() ? 'Expired' : 'Active'}
            </span>
          </div>

          <dl className="detail-list">
            <div><dt>Insured</dt><dd>{policy.holder_first_name}{policy.holder_last_name ? ` ${policy.holder_last_name}` : ''}</dd></div>
            <div><dt>Vehicle</dt><dd>{policy.make_model} · {policy.reg_no}</dd></div>
            <div><dt>Coverage period</dt><dd>{formatDate(policy.start_date)} → {formatDate(policy.end_date)}</dd></div>
            <div><dt>IDV</dt><dd>{formatINR(policy.idv_inr)}</dd></div>
            <div><dt>Coverage type</dt><dd>Own damage (private car)</dd></div>
            <div><dt>Add-ons</dt><dd>{policy.zero_dep_addon ? 'Zero depreciation (2 claims/year)' : 'None'}</dd></div>
            <div><dt>NCB</dt><dd>{policy.ncb_percent}% on renewal</dd></div>
            <div><dt>Base OD premium</dt><dd>{formatINR(policy.base_od_premium_inr)}</dd></div>
          </dl>

          <div className="button-row">
            <Link to={`/claims?policy_no=${policy.policy_no}`} className="btn btn-ghost">
              Claims on this policy
            </Link>
            <Link to="/claims/new" className="btn btn-primary">File a claim</Link>
          </div>
        </section>
      ))}
    </main>
  )
}
