// Auth context: the signed-in account for the customer portal.
//
// Persists the JWT + account in localStorage, exposes login/register/logout,
// and — while pages still expect the old demo-identity shape — a
// `useDemoIdentity` compatibility hook that maps the account to
// { user_id, name }. Identity switchers are gone: the account IS the identity.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import authService, { fetchCurrentUser } from '../services/authService'
import { readStoredToken, storeToken } from '../services/apiClient'

const USER_KEY = 'claimdesk:auth-user'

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
  register: async () => {},
  logout: () => {},
})

export function AuthProvider({ children }) {
  const [token, setToken] = useState(readStoredToken)
  const [user, setUser] = useState(readStoredUser)
  const [ready, setReady] = useState(false)

  // Validate the stored token on mount; refresh the cached account.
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
        // Invalid/expired token: start clean. (401 already cleared the token.)
        setUser(null)
        setToken('')
        storeToken('')
        setReady(true)
      })
    return () => { cancelled = true }
  }, [token])

  // Any API 401 (stale token) ends the session everywhere.
  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null)
      setToken('')
    }
    window.addEventListener('claimdesk:unauthorized', onUnauthorized)
    return () => window.removeEventListener('claimdesk:unauthorized', onUnauthorized)
  }, [])

  const applySession = useCallback(({ access_token, user: account }) => {
    storeToken(access_token)
    localStorage.setItem(USER_KEY, JSON.stringify(account))
    setToken(access_token)
    setUser(account)
  }, [])

  const login = useCallback(async (email, password) => {
    applySession(await authService.loginAccount({ email, password }))
  }, [applySession])

  const register = useCallback(async (full_name, email, password) => {
    applySession(await authService.registerAccount({ full_name, email, password }))
  }, [applySession])

  const logout = useCallback(() => {
    storeToken('')
    localStorage.removeItem(USER_KEY)
    setToken('')
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, token, ready, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

/**
 * Compatibility with the pages built during the demo-identity phase: the
 * signed-in account plays the role the picked demo identity used to play.
 * Memoised: pages put `user` in effect dependency arrays, so this must be a
 * STABLE object between renders or every render would re-trigger their
 * fetches (spinner flashing over already-loaded content).
 */
export function useDemoIdentity() {
  const { user, ready, logout } = useAuth()
  const demoUser = useMemo(
    () => (user ? { user_id: user.id, name: user.full_name, email: user.email } : null),
    [user?.id, user?.full_name, user?.email],
  )
  return {
    user: demoUser,
    identities: [],
    ready,
    select: null, // identity switching is gone — sign out/in instead
    logout,
  }
}
