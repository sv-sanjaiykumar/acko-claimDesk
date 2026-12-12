// Ops shell: dark sidebar (drawer on mobile), topbar, content outlet.

import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, FileText, FileCheck2, Clock, AlertCircle, Wallet,
  Download, UserRound, Bell, Menu, RotateCcw, LogOut, Zap,
} from 'lucide-react'
import { Modal } from '../components/ui'
import { apiClient } from '../services/apiClient'
import { useAuth } from '../context/AuthContext'

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/claims', label: 'Claims', icon: FileText },
  { to: '/automation', label: 'Automation', icon: Zap },
  { to: '/verification', label: 'Verification', icon: FileCheck2 },
  { to: '/sla', label: 'SLA', icon: Clock },
  { to: '/risk-monitoring', label: 'Risk', icon: AlertCircle },
  { to: '/payouts', label: 'Payouts', icon: Wallet },
  { to: '/reports', label: 'Reports', icon: Download },
  { to: '/customers', label: 'Customers', icon: UserRound },
  { to: '/notifications', label: 'Notifications', icon: Bell },
]

export default function AppLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)
  const location = useLocation()
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  function handleSignOut() {
    logout()
    navigate('/login', { replace: true })
  }

  // Close the mobile drawer on navigation.
  useEffect(() => { setDrawerOpen(false) }, [location.pathname])

  async function handleReset() {
    setResetting(true)
    try {
      await apiClient.post('/api/admin/reset')
    } finally {
      setResetting(false)
      setConfirmReset(false)
    }
  }

  const sidebar = (
    <nav className="sidebar-nav" aria-label="Ops sections">
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) => 'side-link' + (isActive ? ' active' : '')}
        >
          <item.icon size={17} strokeWidth={2} aria-hidden="true" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="ops-shell">
      <aside className="sidebar" id="ops-sidebar">
        <div className="sidebar-brand">
          <LayoutDashboard size={20} strokeWidth={2} aria-hidden="true" />
          ClaimDesk Ops
        </div>
        {sidebar}
        <div className="sidebar-foot">
          <button className="btn btn-small btn-ghost btn-block" style={{ color: '#94a3b8', borderColor: '#334155' }}
            onClick={() => setConfirmReset(true)}>
            <RotateCcw size={14} strokeWidth={2} /> Reset demo data
          </button>
        </div>
      </aside>
      {drawerOpen && <div className="sidebar-overlay" onClick={() => setDrawerOpen(false)} aria-hidden="true" />}

      <div className="ops-main">
        <header className="topbar">
          <button className="icon-btn menu-toggle" aria-label="Open menu" aria-controls="ops-sidebar"
            onClick={() => setDrawerOpen(true)}>
            <Menu size={20} strokeWidth={2} />
          </button>
          <h1>Claims operations</h1>
          <div className="topbar-actions">
            {user && (
              <>
                <span className="badge badge-muted">{user.full_name} · {user.role}</span>
                <button className="icon-btn" aria-label="Sign out" title="Sign out"
                        onClick={handleSignOut}>
                  <LogOut size={18} strokeWidth={2} />
                </button>
              </>
            )}
          </div>
        </header>
        <Outlet />
      </div>

      {confirmReset && (
        <Modal title="Reset demo data?" onClose={() => setConfirmReset(false)}>
          <p style={{ margin: 0, color: 'var(--text-2)', fontSize: '0.92rem' }}>
            This wipes the database and reloads the original seed claims. Any claims filed during
            the demo are lost.
          </p>
          <div className="modal-actions">
            <button className="btn btn-ghost" onClick={() => setConfirmReset(false)}>Cancel</button>
            <button className="btn btn-danger" onClick={handleReset} disabled={resetting}>
              {resetting ? 'Resetting…' : 'Reset database'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
