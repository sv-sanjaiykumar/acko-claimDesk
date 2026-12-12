// Application routes for the ops portal. The login page stands alone; every
// ops module lives in the sidebar layout and requires an ops session.

import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from '../layouts/AppLayout'
import LoginPage from '../pages/LoginPage'
import DashboardPage from '../pages/DashboardPage'
import ClaimsPage from '../pages/ClaimsPage'
import ClaimDetailPage from '../pages/ClaimDetailPage'
import VerificationPage from '../pages/VerificationPage'
import SlaPage from '../pages/SlaPage'
import RiskMonitoringPage from '../pages/RiskMonitoringPage'
import AutomationPage from '../pages/AutomationPage'
import PayoutsPage from '../pages/PayoutsPage'
import ReportsPage from '../pages/ReportsPage'
import CustomersPage from '../pages/CustomersPage'
import NotificationsPage from '../pages/NotificationsPage'
import { useAuth } from '../context/AuthContext'

function RequireOps({ children }) {
  const { token, ready } = useAuth()
  if (!ready && !token) return null // still validating the stored token
  if (!token) return <Navigate to="/login" replace />
  return children
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<AppLayout />}>
        <Route path="/" element={<RequireOps><DashboardPage /></RequireOps>} />
        <Route path="/dashboard" element={<RequireOps><DashboardPage /></RequireOps>} />
        <Route path="/claims" element={<RequireOps><ClaimsPage /></RequireOps>} />
        <Route path="/claims/:claimId" element={<RequireOps><ClaimDetailPage /></RequireOps>} />
        <Route path="/automation" element={<RequireOps><AutomationPage /></RequireOps>} />
        <Route path="/verification" element={<RequireOps><VerificationPage /></RequireOps>} />
        <Route path="/sla" element={<RequireOps><SlaPage /></RequireOps>} />
        <Route path="/risk-monitoring" element={<RequireOps><RiskMonitoringPage /></RequireOps>} />
        <Route path="/payouts" element={<RequireOps><PayoutsPage /></RequireOps>} />
        <Route path="/reports" element={<RequireOps><ReportsPage /></RequireOps>} />
        <Route path="/customers" element={<RequireOps><CustomersPage /></RequireOps>} />
        <Route path="/notifications" element={<RequireOps><NotificationsPage /></RequireOps>} />
        <Route path="*" element={<RequireOps><DashboardPage /></RequireOps>} />
      </Route>
    </Routes>
  )
}
