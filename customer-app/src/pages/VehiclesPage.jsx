// My Vehicles: policies rendered as vehicle cards. "Set as my policy" powers
// the dashboard/claims scoping in this demo (no customer accounts yet).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Car, ShieldCheck, ShieldAlert, BadgeCheck } from 'lucide-react'
import { EmptyState, Spinner, ErrorNote } from '../components/ui'
import { listPolicies } from '../services/policyService'
import { useDemoIdentity } from '../context/DemoUserContext'
import { formatDate, formatINR } from '../utils/format'

const POLICY_KEY = 'claimdesk:policy_no'

export default function VehiclesPage() {
  const { user } = useDemoIdentity()
  const [policies, setPolicies] = useState([])
  const [myPolicy, setMyPolicy] = useState(() => localStorage.getItem(POLICY_KEY))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    // Only the current customer's vehicles.
    listPolicies({ userId: user?.user_id })
      .then((data) => { if (!cancelled) setPolicies(data.policies) })
      .catch(() => { if (!cancelled) setError('Could not load vehicles. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user?.user_id])

  function setAsMine(policyNo) {
    localStorage.setItem(POLICY_KEY, policyNo)
    setMyPolicy(policyNo)
  }

  return (
    <main className="page">
      <h1>My vehicles</h1>
      <p className="hint">
        Vehicles insured under the current demo identity&rsquo;s policies.
      </p>

      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && policies.length === 0 && (
        <EmptyState icon={Car} title="No vehicles found">
          <p>The policy dataset appears to be empty. Try resetting the demo data.</p>
        </EmptyState>
      )}

      <div className="vehicle-grid">
        {policies.map((policy) => {
          const isExpired = new Date(policy.end_date) < new Date()
          const isMine = myPolicy === policy.policy_no
          return (
            <section key={policy.policy_no} className={'card vehicle-card' + (isMine ? ' mine' : '')}>
              <div className="vehicle-head">
                <Car size={22} strokeWidth={2} aria-hidden="true" />
                <div>
                  <h2>{policy.make_model}</h2>
                  <p className="hint">{policy.reg_no} · {policy.city ?? '—'}</p>
                </div>
                {isMine && <span className="badge badge-info">My policy</span>}
              </div>

              <dl className="detail-list compact">
                <div><dt>Policy</dt><dd>{policy.policy_no}</dd></div>
                <div><dt>Cover until</dt><dd>{formatDate(policy.end_date)}</dd></div>
                <div><dt>IDV</dt><dd>{formatINR(policy.idv_inr)}</dd></div>
                <div><dt>Add-ons</dt><dd>{policy.zero_dep_addon ? 'Zero depreciation' : '—'}</dd></div>
              </dl>

              <p className={'ins-status ' + (isExpired ? 'expired' : 'active')}>
                {isExpired
                  ? <><ShieldAlert size={15} aria-hidden="true" /> Expired</>
                  : <><ShieldCheck size={15} aria-hidden="true" /> Insured</>}
              </p>

              <div className="button-row">
                <Link to="/policies" className="btn btn-ghost">View policy</Link>
                {!isMine && (
                  <button className="btn btn-secondary" onClick={() => setAsMine(policy.policy_no)}>
                    <BadgeCheck size={16} strokeWidth={2} /> This is my policy
                  </button>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </main>
  )
}
