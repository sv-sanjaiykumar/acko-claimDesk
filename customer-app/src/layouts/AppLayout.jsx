// Customer app shell: top header with navigation, mobile menu, shared main area.

import { useState } from 'react'
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom'
import { Car, Menu, X, Bell, UserRound, LogOut } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

const NAV_LINKS = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/claims', label: 'My claims' },
  { to: '/vehicles', label: 'Vehicles' },
  { to: '/policies', label: 'Policies' },
  { to: '/support', label: 'Support' },
]

export default function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  function handleSignOut() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <Link to="/" className="brand" onClick={() => setMenuOpen(false)}>
            <Car size={22} strokeWidth={2} aria-hidden="true" />
            <span>ClaimDesk</span>
          </Link>

          <nav className={'main-nav' + (menuOpen ? ' open' : '')} aria-label="Main">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="header-actions">
            <Link to="/notifications" className="icon-btn" aria-label="Notifications">
              <Bell size={19} strokeWidth={2} />
            </Link>
            <Link to="/profile" className="icon-btn" aria-label="Profile">
              <UserRound size={19} strokeWidth={2} />
            </Link>
            {user && (
              <button className="icon-btn" aria-label="Sign out" title={`Sign out ${user.full_name}`}
                      onClick={handleSignOut}>
                <LogOut size={19} strokeWidth={2} />
              </button>
            )}
            <button
              className="icon-btn menu-toggle"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={20} strokeWidth={2} /> : <Menu size={20} strokeWidth={2} />}
            </button>
          </div>
        </div>
      </header>

      <Outlet />
    </div>
  )
}
