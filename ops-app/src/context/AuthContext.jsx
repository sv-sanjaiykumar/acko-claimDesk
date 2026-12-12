// Auth context for the ops portal: the signed-in ops account + JWT.
//
// Persists the token in localStorage, validates it against /api/auth/me on
// load, and enforces the ops role client-side too (the backend rejects
// non-ops tokens on ops-only endpoints anyway — this just avoids the error
// screens).

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import authService, { fetchCurrentUser } from '../services/authService'
import { readStoredToken, storeToken } from '../services/apiClient'

const USER_KEY = 'claimdesk:ops-user'

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null')
  } catch {
    return null
  }
}

const AuthContext = createContext({
  user: null, // { id, full_name, email, role }
  token: '',
  ready: false,
  login: async () => {},
  logout: () => {},
})

export function AuthProvider({ children }) {
  const [token, setToken] = useState(readStoredToken)
  const [user, setUser] = useState(readStoredUser)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    if (!token) {
      setUser(null)
      setReady(true)
      return undefined
    }
    fetchCurrentUser()
      .then((me) => {
        if (cancelled) return
        setUser(me)
        localStorage.setItem(USER_KEY, JSON.stringify(me))
        setReady(true)
      })
      .catch(() => {
        if (cancelled) return
        setUser(null)
        setToken('')
        storeToken('')
        setReady(true)
      })
    return () => { cancelled = true }
  }, [token])

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null)
      setToken('')
    }
    window.addEventListener('claimdesk:unauthorized', onUnauthorized)
    return () => window.removeEventListener('claimdesk:unauthorized', onUnauthorized)
  }, [])

  const login = useCallback(async (email, password) => {
    const session = await authService.loginAccount({ email, password })
    if (session.user.role !== 'ops') {
      throw new Error('This account is a customer account — use the customer portal.')
    }
    storeToken(session.access_token)
    localStorage.setItem(USER_KEY, JSON.stringify(session.user))
    setToken(session.access_token)
    setUser(session.user)
  }, [])

  const logout = useCallback(() => {
    storeToken('')
    localStorage.removeItem(USER_KEY)
    setToken('')
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, token, ready, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
