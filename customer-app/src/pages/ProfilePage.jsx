// Profile: identity comes from the demo identity (policy holder record —
// read-only until the auth phase lands).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { UserRound, Info } from 'lucide-react'
import { Spinner, ErrorNote, EmptyState } from '../components/ui'
import { listPolicies } from '../services/policyService'
import { useDemoIdentity } from '../context/DemoUserContext'
import { formatDate } from '../utils/format'

export default function ProfilePage() {
  const { user, identities, select } = useDemoIdentity()
  const [policy, setPolicy] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user) return undefined
    let cancelled = false
    listPolicies({ userId: user.user_id })
      .then((data) => {
        if (cancelled) return
        // Show the policy relevant to the demo context, else the first one.
        const policyNo = localStorage.getItem('claimdesk:policy_no')
        setPolicy(data.policies.find((p) => p.policy_no === policyNo)
          ?? data.policies[0] ?? null)
      })
      .catch(() => { if (!cancelled) setError('Could not load your profile. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user])

  return (
    <main className="page">
      <h1>Profile</h1>
      <ErrorNote>{error}</ErrorNote>
      {loading && <Spinner />}

      {!loading && !policy && (
        <EmptyState icon={UserRound} title="No policy selected">
          <p>Pick your policy under <Link to="/vehicles" className="text-link">Vehicles</Link> to see your profile.</p>
        </EmptyState>
      )}

      {policy && (
        <>
          <div className="banner">
            <Info size={18} strokeWidth={2} aria-hidden="true" />
            <p>
              Customer accounts aren&apos;t part of the backend yet, so the profile is read-only
              and comes from your policy record.
            </p>
          </div>
          <section className="card">
            <div className="vehicle-head">
              <UserRound size={22} strokeWidth={2} aria-hidden="true" />
              <h2>{policy.holder_first_name}{policy.holder_last_name ? ` ${policy.holder_last_name}` : ''}</h2>
            </div>
            <dl className="detail-list">
              <div><dt>Policy</dt><dd>{policy.policy_no}</dd></div>
              <div><dt>City</dt><dd>{policy.city ?? '—'}</dd></div>
              <div><dt>Vehicle</dt><dd>{policy.make_model} · {policy.reg_no}</dd></div>
              <div><dt>Cover until</dt><dd>{formatDate(policy.end_date)}</dd></div>
            </dl>
          </section>

          {identities.length > 1 && (
            <section className="card">
              <h2>Switch demo identity</h2>
              <p className="hint">Each identity sees only their own policies and claims.</p>
              <div className="button-row">
                {identities.map((identity) => (
                  <button
                    key={identity.user_id}
                    className={'btn ' + (identity.user_id === user?.user_id ? 'btn-secondary' : 'btn-ghost')}
                    onClick={() => select(identity)}
                  >
                    {identity.name}
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  )
}
