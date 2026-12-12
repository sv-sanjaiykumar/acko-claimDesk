// Shared auth form shell for Login/Register. Talks to the real
// /api/auth endpoints; on success the AuthContext holds the session and the
// user lands in the portal.

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Car, Eye, EyeOff, Loader2, CircleAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function AuthForm({ mode }) {
  const isLogin = mode === 'login'
  const navigate = useNavigate()
  const { login, register } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    try {
      if (isLogin) {
        await login(email, password)
      } else {
        await register(String(data.get('full_name') ?? '').trim(), email, password)
      }
      navigate('/policies', { replace: true })
    } catch (err) {
      setError(err.message.replace(/^API error /, ''))
      setSubmitting(false)
    }
  }

  return (
    <main className="page auth-page">
      <div className="card auth-card">
        <div className="auth-brand">
          <Car size={26} strokeWidth={2} aria-hidden="true" />
          <h1>{isLogin ? 'Sign in to ClaimDesk' : 'Create your account'}</h1>
        </div>

        {error && (
          <div className="banner banner-error">
            <CircleAlert size={18} strokeWidth={2} aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="form-grid">
          {!isLogin && (
            <label>
              Full name
              <input type="text" name="full_name" placeholder="Your name" required minLength={2} />
            </label>
          )}
          <label>
            Email
            <input type="email" name="email" placeholder="you@example.com" required />
          </label>
          <label>
            Password
            <span className="password-field">
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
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
            <>New here? <Link to="/register" className="text-link">Create an account</Link></>
          ) : (
            <>Already have an account? <Link to="/login" className="text-link">Sign in</Link></>
          )}
        </p>
        {isLogin && (
          <p className="hint">
            Demo: <strong>arjun.demo@claimdesk.dev</strong> · password <strong>demo1234</strong>
          </p>
        )}
      </div>
    </main>
  )
}
