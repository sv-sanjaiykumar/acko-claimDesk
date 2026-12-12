// Application routes for the ops portal. The login page stands alone; every
// ops module lives in the sidebar layout.

import { Route, Routes } from 'react-router-dom'
import AppLayout from '../layouts/AppLayout'
import LoginPage from '../pages/LoginPage'
import DashboardPage from '../pages/DashboardPage'
import ClaimsPage from '../pages/ClaimsPage'
import ClaimDetailPage from '../pages/ClaimDetailPage'
import VerificationPage from '../pages/VerificationPage'
import SlaPage from '../pages/SlaPage'
import RiskMonitoringPage from '../pages/RiskMonitoringPage'
import PayoutsPage from '../pages/PayoutsPage'
import ReportsPage from '../pages/ReportsPage'
import CustomersPage from '../pages/CustomersPage'
import NotificationsPage from '../pages/NotificationsPage'

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<AppLayout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/claims" element={<ClaimsPage />} />
        <Route path="/claims/:claimId" element={<ClaimDetailPage />} />
        <Route path="/verification" element={<VerificationPage />} />
        <Route path="/sla" element={<SlaPage />} />
        <Route path="/risk-monitoring" element={<RiskMonitoringPage />} />
        <Route path="/payouts" element={<PayoutsPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/customers" element={<CustomersPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="*" element={<DashboardPage />} />
      </Route>
    </Routes>
  )
}
