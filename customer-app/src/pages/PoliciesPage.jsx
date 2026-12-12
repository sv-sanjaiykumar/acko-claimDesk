// My Policies: only the current demo customer's policies, never the whole
// dataset. Includes the identity switcher (no login yet — choose which
// seeded customer you are viewing as) and per-policy "file another claim".

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleUserRound, FilePlus2, ScrollText } from 'lucide-react'
import { EmptyState, Spinner, ErrorNote } from '../components/ui'
import { useDemoIdentity } from '../context/DemoUserContext'
import { listPolicies } from '../services/policyService'
import { formatDate, formatINR } from '../utils/format'

export default function PoliciesPage() {
  const { user, identities, ready, select } = useDemoIdentity()
  const [policies, setPolicies] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Refetch whenever the viewing identity changes — this page shows one
  // customer's policies, scoped by the backend (?user_id=).
  useEffect(() => {
    if (!user) return undefined // identity still bootstrapping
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

      {identities.length > 0 && (
        <div className="identity-bar card">
          <CircleUserRound size={18} aria-hidden="true" />
          <label>
            <span className="hint">Viewing as</span>
            <select
              value={user?.user_id ?? ''}
              onChange={(e) => {
                const next = identities.find((o) => o.user_id === Number(e.target.value))
                if (next) select(next)
              }}
            >
              {identities.map((identity) => (
                <option key={identity.user_id} value={identity.user_id}>
                  {identity.name}
                </option>
              ))}
            </select>
          </label>
          <span className="hint">Demo mode: switch customer to see their data.</span>
        </div>
      )}

      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && ready && !user && (
        <EmptyState icon={CircleUserRound} title="No identity selected" />
      )}

      {!loading && user && policies.length === 0 && (
        <EmptyState icon={ScrollText} title="No policies for this customer">
          <p>Switch the demo identity above or reset the demo data.</p>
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
