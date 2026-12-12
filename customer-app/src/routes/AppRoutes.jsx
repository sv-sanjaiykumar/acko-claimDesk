// Application routes. Everything except auth pages lives in the app layout.

import { Route, Routes } from 'react-router-dom'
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

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<AuthForm mode="login" />} />
      <Route path="/register" element={<AuthForm mode="register" />} />

      <Route element={<AppLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/claims" element={<ClaimsListPage />} />
        <Route path="/claims/new" element={<FileClaimPage />} />
        <Route path="/claims/:claimId" element={<TrackClaimPage />} />
        <Route path="/vehicles" element={<VehiclesPage />} />
        <Route path="/policies" element={<PoliciesPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/support" element={<SupportPage />} />
        {/* Track aliases kept for older links */}
        <Route path="/track" element={<TrackClaimPage />} />
        <Route path="/track/:claimId" element={<TrackClaimPage />} />
        <Route path="*" element={<HomePage />} />
      </Route>
    </Routes>
  )
}
