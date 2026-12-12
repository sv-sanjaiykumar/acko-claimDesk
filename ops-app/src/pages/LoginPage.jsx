// Ops authentication screen. Signs in against /api/auth/login; the backend
// rejects non-ops accounts on ops endpoints, and the context additionally
// bounces customer accounts with a clear message.

import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Loader2, CircleAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function LoginPage() {
  const { login, token } = useAuth()
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (token) {
    return <Navigate to="/dashboard" replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    const data = new FormData(event.currentTarget)
    try {
      await login(String(data.get('email') ?? '').trim(), String(data.get('password') ?? ''))
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err.message.replace(/^API error /, ''))
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <LayoutDashboard size={24} strokeWidth={2} aria-hidden="true" />
          <h1>ClaimDesk Ops</h1>
        </div>

        {error && (
          <div className="banner banner-error">
            <CircleAlert size={18} strokeWidth={2} aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label>
            Work email
            <input type="email" name="email" placeholder="ops@claimdesk.dev" required />
          </label>
          <label>
            Password
            <input type="password" name="password" placeholder="••••••••" required />
          </label>
          <button className="btn btn-primary btn-block" disabled={submitting}>
            {submitting && <Loader2 size={15} className="spin" aria-hidden="true" />}
            Sign in
          </button>
        </form>

        <p className="hint auth-switch">
          Demo: <strong>ops@claimdesk.dev</strong> · password <strong>demo1234</strong>
        </p>
        <p className="auth-switch">
          <Link to="/">Customer portal sign-in →</Link>
        </p>
      </div>
    </main>
  )
}
