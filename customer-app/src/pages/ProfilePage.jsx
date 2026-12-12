// Profile: identity from the selected policy (no customer accounts in the
// backend yet, so this is read-only until the auth phase lands).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { UserRound, Info } from 'lucide-react'
import { Spinner, ErrorNote, EmptyState } from '../components/ui'
import { listPolicies } from '../services/policyService'
import { formatDate } from '../utils/format'

const POLICY_KEY = 'claimdesk:policy_no'

export default function ProfilePage() {
  const [policy, setPolicy] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const policyNo = localStorage.getItem(POLICY_KEY)
    listPolicies()
      .then((data) => setPolicy(data.policies.find((p) => p.policy_no === policyNo) ?? null))
      .catch(() => setError('Could not load your profile. Is the backend running?'))
      .finally(() => setLoading(false))
  }, [])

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
        </>
      )}
    </main>
  )
}
