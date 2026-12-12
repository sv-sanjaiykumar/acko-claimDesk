// Application routes.
// Phase 1 contains only the temporary dashboard; the claims queue and claim
// detail pages arrive in later phases.

import { Route, Routes } from 'react-router-dom'
import DashboardPage from '../pages/DashboardPage'

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<DashboardPage />} />
    </Routes>
  )
}
