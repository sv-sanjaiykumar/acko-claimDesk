// Application routes.
// /file — claim filing wizard; /track — claim tracking.

import { Route, Routes } from 'react-router-dom'
import FileClaimPage from '../pages/FileClaimPage'
import HomePage from '../pages/HomePage'
import TrackClaimPage from '../pages/TrackClaimPage'

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/file" element={<FileClaimPage />} />
      <Route path="/track" element={<TrackClaimPage />} />
      <Route path="/track/:claimId" element={<TrackClaimPage />} />
      <Route path="*" element={<HomePage />} />
    </Routes>
  )
}
