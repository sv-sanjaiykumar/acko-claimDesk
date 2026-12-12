// My Policies: only the signed-in customer's policies, never the whole
// dataset. The backend scopes by the bearer token; per-policy
// "file another claim" links into the pre-filled wizard.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleUserRound, FilePlus2, ScrollText } from 'lucide-react'
import { EmptyState, Spinner, ErrorNote } from '../components/ui'
import { useDemoIdentity } from '../context/DemoUserContext'
import { listPolicies } from '../services/policyService'
import { formatDate, formatINR } from '../utils/format'

export default function PoliciesPage() {
  const { user, ready } = useDemoIdentity()
  const [policies, setPolicies] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Refetch on sign-in changes — the backend scopes to the token's account.
  useEffect(() => {
    if (!user) return undefined // session still loading
    let cancelled = false
    setLoading(true)
    setError('')
    listPolicies({ userId: user.user_id })
      .then((data) => { if (!cancelled) setPolicies(data.policies) })
      .catch(() => { if (!cancelled) setError('Could not load policies. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user])

  return (
    <main className="page">
      <h1>My policies</h1>
      <p className="hint">
        Coverage details for {user ? user.name : 'your'}&rsquo;s policies. You can
        file any number of claims on a policy — one per incident.
      </p>

      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && ready && !user && (
        <EmptyState icon={CircleUserRound} title="Not signed in" />
      )}

      {!loading && user && policies.length === 0 && (
        <EmptyState icon={ScrollText} title="No policies on this account">
          <p>Policies you hold will appear here once issued.</p>
        </EmptyState>
      )}

      {!loading && policies.map((policy) => (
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
            {/* Prefills the wizard with THIS policy — no re-entering numbers. */}
            <Link
              to={`/claims/new?policy_no=${encodeURIComponent(policy.policy_no)}`}
              className="btn btn-primary"
            >
              <FilePlus2 size={15} strokeWidth={2} aria-hidden="true" /> File another claim
            </Link>
          </div>
        </section>
      ))}
    </main>
  )
}
