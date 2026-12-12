// Demo identity: who is browsing the customer portal right now.
//
// The backend has no login yet, so the portal picks a seeded customer
// (a policy holder) and remembers the choice in localStorage. Every
// "my data" page (policies, claims, dashboard, notifications) scopes its
// API calls to this identity. When token auth lands, this hook becomes a
// thin wrapper over the session instead.

import { useCallback, useState } from 'react'

const KEY = 'claimdesk:user'

/** Read the stored identity without React state (usable at module scope). */
export function readDemoUser() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}

export function useDemoUser() {
  const [user, setUser] = useState(readDemoUser)

  const select = useCallback((next) => {
    if (next) {
      localStorage.setItem(KEY, JSON.stringify(next))
    } else {
      localStorage.removeItem(KEY)
    }
    setUser(next)
  }, [])

  return [user, select]
}

export default useDemoUser
