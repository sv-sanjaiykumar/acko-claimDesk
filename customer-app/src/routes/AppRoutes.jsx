// Application routes. Auth pages stand alone; everything else lives in the
// app layout and requires a signed-in session (the guard redirects to login).

import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AppLayout from '../layouts/AppLayout'
import HomePage from '../pages/HomePage'
import DashboardPage from '../pages/DashboardPage'
import FileClaimPage from '../pages/FileClaimPage'
import TrackClaimPage from '../pages/TrackClaimPage'
import ClaimsListPage from '../pages/ClaimsListPage'
import VehiclesPage from '../pages/VehiclesPage'
import PoliciesPage from '../pages/PoliciesPage'
import NotificationsPage from '../pages/NotificationsPage'
import ProfilePage from '../pages/ProfilePage'
import SupportPage from '../pages/SupportPage'
import AuthForm from '../pages/AuthForm'
import { useAuth } from '../context/AuthContext'

function RequireAuth({ children }) {
  const { token, ready } = useAuth()
  const location = useLocation()
  if (!ready && !token) return null // still validating the stored token
  if (!token) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}

function RedirectIfAuthed({ children }) {
  const { token } = useAuth()
  if (token) return <Navigate to="/policies" replace />
  return children
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<RedirectIfAuthed><AuthForm mode="login" /></RedirectIfAuthed>} />
      <Route path="/register" element={<RedirectIfAuthed><AuthForm mode="register" /></RedirectIfAuthed>} />

      <Route element={<AppLayout />}>
        <Route path="/" element={<RequireAuth><HomePage /></RequireAuth>} />
        <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
        <Route path="/claims" element={<RequireAuth><ClaimsListPage /></RequireAuth>} />
        <Route path="/claims/new" element={<RequireAuth><FileClaimPage /></RequireAuth>} />
        <Route path="/claims/:claimId" element={<RequireAuth><TrackClaimPage /></RequireAuth>} />
        <Route path="/vehicles" element={<RequireAuth><VehiclesPage /></RequireAuth>} />
        <Route path="/policies" element={<RequireAuth><PoliciesPage /></RequireAuth>} />
        <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
        <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
        <Route path="/support" element={<RequireAuth><SupportPage /></RequireAuth>} />
        {/* Track aliases kept for older links */}
        <Route path="/track" element={<RequireAuth><TrackClaimPage /></RequireAuth>} />
        <Route path="/track/:claimId" element={<RequireAuth><TrackClaimPage /></RequireAuth>} />
        <Route path="*" element={<RequireAuth><HomePage /></RequireAuth>} />
      </Route>
    </Routes>
  )
}
