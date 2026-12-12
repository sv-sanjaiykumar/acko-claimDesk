// Ops authentication screen. The backend has no auth API yet — submitting
// shows an honest notice rather than pretending to sign in.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LayoutDashboard, Info, Loader2 } from 'lucide-react'

export default function LoginPage() {
  const [submitting, setSubmitting] = useState(false)

  function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    // Intentional: no auth endpoint exists in the backend (see report).
    setTimeout(() => setSubmitting(false), 400)
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <LayoutDashboard size={24} strokeWidth={2} aria-hidden="true" />
          <h1>ClaimDesk Ops</h1>
        </div>

        <div className="banner">
          <Info size={18} strokeWidth={2} aria-hidden="true" />
          <p>
            Role-based authentication isn&apos;t part of the backend API yet — all ops features
            are currently open. This screen is ready to wire up when the auth phase lands.
          </p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label>
            Work email
            <input type="email" placeholder="you@company.example" required />
          </label>
          <label>
            Password
            <input type="password" placeholder="••••••••" required />
          </label>
          <button className="btn btn-primary btn-block" disabled={submitting}>
            {submitting && <Loader2 size={15} className="spin" aria-hidden="true" />}
            Sign in
          </button>
        </form>

        <p className="auth-switch">
          <Link to="/dashboard">Continue to the ops dashboard →</Link>
        </p>
      </div>
    </main>
  )
}
