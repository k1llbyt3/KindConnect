import React from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import ThemeToggle from './ThemeToggle'
import { useAuth } from '../context/AuthContext'

export default function Navbar() {
  const { isAuthenticated, profile, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const handleLogout = async () => {
    await logout()
    navigate('/auth')
  }

  return (
    <nav
      aria-label="Primary navigation"
      style={{
        padding: '0.6rem 1.25rem',
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 1000,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: 'var(--card-bg)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', textDecoration: 'none', color: 'var(--text-main)' }}>
        <img src="/logo.png" alt="KindConnect Logo" style={{ height: '40px', width: 'auto' }} />
        <span style={{ fontWeight: 700, fontSize: '1.05rem', fontFamily: 'Outfit, sans-serif' }}>KindConnect</span>
      </Link>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/dashboard" className={location.pathname === '/dashboard' ? 'nav-link active' : 'nav-link'}>Dashboard</Link>
        <Link to="/submit" className={location.pathname === '/submit' ? 'nav-link active' : 'nav-link'}>Report</Link>
        <Link to="/funding" className={location.pathname === '/funding' ? 'nav-link active' : 'nav-link'}>Resources</Link>
        <Link to="/impact-feed" className={location.pathname === '/impact-feed' ? 'nav-link active' : 'nav-link'}>Impact</Link>

        {isAuthenticated ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)', border: '1px solid var(--border)', padding: '0.2rem 0.55rem', borderRadius: '999px', textTransform: 'capitalize' }}>
              {(profile?.role || 'citizen').replace('_', ' ')}
            </span>
            <button onClick={handleLogout} className="btn-secondary" style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}>
              Sign Out
            </button>
          </div>
        ) : (
          <Link to="/auth" className="btn-primary" style={{ padding: '0.4rem 0.85rem', fontSize: '0.82rem', textDecoration: 'none' }}>
            Sign In
          </Link>
        )}
        <ThemeToggle />
      </div>
    </nav>
  )
}
