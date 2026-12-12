// Demo identity context: who is browsing the customer portal.
//
// Bootstraps once (from the seeded policy holders), remembers the choice in
// localStorage, and exposes `user` / `identities` / `select` to every page.
// All "my data" pages scope their API calls to this identity. When real auth
// lands, this provider becomes the session wrapper and the seeding goes away.

import { createContext, useContext, useEffect, useState } from 'react'
import { readDemoUser, useDemoUser } from '../hooks/useDemoUser'
import { listPolicies } from '../services/policyService'

const DemoUserContext = createContext({ user: null, identities: [], ready: false })

export function DemoUserProvider({ children }) {
  const [user, select] = useDemoUser()
  const [identities, setIdentities] = useState([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    listPolicies()
      .then(({ policies }) => {
        if (cancelled) return
        // One identity per customer account (a holder may hold several policies).
        const byId = new Map()
        for (const policy of policies) {
          if (policy.user_id == null) continue
          if (!byId.has(policy.user_id)) {
            byId.set(policy.user_id, { user_id: policy.user_id, name: policy.holder_first_name })
          }
        }
        const options = [...byId.values()]
        setIdentities(options)

        // Keep the stored choice if it still exists; otherwise default to
        // the first seeded customer so "my data" is never the whole dataset.
        const stored = readDemoUser()
        const valid = stored && options.some((o) => o.user_id === stored.user_id)
        if (!valid && options.length > 0) select(options[0])
        setReady(true)
      })
      .catch(() => {
        // Backend down: pages show their own fetch errors.
        if (!cancelled) setReady(true)
      })
    return () => { cancelled = true }
  }, [select])

  return (
    <DemoUserContext.Provider value={{ user, identities, ready, select }}>
      {children}
    </DemoUserContext.Provider>
  )
}

export function useDemoIdentity() {
  return useContext(DemoUserContext)
}
