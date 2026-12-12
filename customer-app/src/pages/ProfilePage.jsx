// Profile: the signed-in account (real auth) plus the policy record.

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { UserRound, Info, LogOut } from 'lucide-react'
import { Spinner, ErrorNote, EmptyState } from '../components/ui'
import { listPolicies } from '../services/policyService'
import { useAuth } from '../context/AuthContext'
import { formatDate } from '../utils/format'

export default function ProfilePage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [policy, setPolicy] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user) return undefined
    let cancelled = false
    listPolicies({ userId: user.id })
      .then((data) => {
        if (cancelled) return
        // Prefer the policy the user last interacted with, else the first one.
        const policyNo = localStorage.getItem('claimdesk:policy_no')
        setPolicy(data.policies.find((p) => p.policy_no === policyNo)
          ?? data.policies[0] ?? null)
      })
      .catch(() => { if (!cancelled) setError('Could not load your profile. Is the backend running?') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user])

  function handleSignOut() {
    logout()
    navigate('/login', { replace: true })
  }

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

      {user && (
        <section className="card">
          <div className="vehicle-head">
            <UserRound size={22} strokeWidth={2} aria-hidden="true" />
            <h2>{user.full_name}</h2>
          </div>
          <dl className="detail-list">
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Role</dt><dd>{user.role}</dd></div>
          </dl>
          <div className="button-row">
            <button className="btn btn-ghost" onClick={handleSignOut}>
              <LogOut size={16} strokeWidth={2} aria-hidden="true" /> Sign out
            </button>
          </div>
        </section>
      )}

      {policy && (
        <>
          <div className="banner">
            <Info size={18} strokeWidth={2} aria-hidden="true" />
            <p>
              Contact details come from your policy record and are read-only here —
              reach <Link to="/support" className="text-link">Support</Link> to change them.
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
