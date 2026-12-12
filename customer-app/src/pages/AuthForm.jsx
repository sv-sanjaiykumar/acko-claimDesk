// Shared auth form shell for Login/Register. The backend has no
// authentication API yet, so submitting shows an honest notice instead of
// pretending to sign in.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Car, Eye, EyeOff, Info, Loader2 } from 'lucide-react'

export default function AuthForm({ mode }) {
  const isLogin = mode === 'login'
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    // Intentional: no auth endpoint exists to call (see project report).
    setTimeout(() => setSubmitting(false), 400)
  }

  return (
    <main className="page auth-page">
      <div className="card auth-card">
        <div className="auth-brand">
          <Car size={26} strokeWidth={2} aria-hidden="true" />
          <h1>{isLogin ? 'Sign in to ClaimDesk' : 'Create your account'}</h1>
        </div>

        <div className="banner">
          <Info size={18} strokeWidth={2} aria-hidden="true" />
          <p>
            Authentication isn&apos;t part of the backend API yet, so this screen is a preview —
            submitting keeps you here.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="form-grid">
          {!isLogin && (
            <label>
              Full name
              <input type="text" placeholder="Your name" required />
            </label>
          )}
          <label>
            Email
            <input type="email" placeholder="you@example.com" required />
          </label>
          <label>
            Password
            <span className="password-field">
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder={isLogin ? 'Your password' : 'At least 8 characters'}
                minLength={isLogin ? undefined : 8}
                required
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
          <button className="btn btn-primary" disabled={submitting}>
            {submitting && <Loader2 size={16} className="spin" aria-hidden="true" />}
            {isLogin ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="hint auth-switch">
          {isLogin ? (
            <>New here? <Link to="/register" className="text-link">Create an account</Link> · <Link to="/dashboard" className="text-link">Continue without signing in</Link></>
          ) : (
            <>Already have an account? <Link to="/login" className="text-link">Sign in</Link></>
          )}
        </p>
      </div>
    </main>
  )
}
