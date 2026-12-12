// Compatibility module: the demo-identity context is replaced by real auth.
// Pages still import `useDemoIdentity` from here — it now reads the signed-in
// account (see AuthContext). New code should use `useAuth` instead.

export { useDemoIdentity } from './AuthContext'
