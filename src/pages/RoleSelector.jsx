import React from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const WORKSPACES = [
  { title: 'Submit Incident Report', path: '/submit', desc: 'Report community needs with optional map coordinates and privacy controls.' },
  { title: 'Operations Dashboard', path: '/dashboard', desc: 'Crisis intelligence map, triage queue, duplicate warnings, and impact analytics.' },
  { title: 'Volunteer Registration', path: '/register', desc: 'Register your skills, area, and availability for coordinated assignments.' },
  { title: 'My Tasks', path: '/tasks', desc: 'Accept assigned missions, view task briefs, and submit completion updates.' },
  { title: 'Verify Task Completion', path: '/verify-task', desc: 'Submit completion verification notes and evidence for an assigned task.' },
  { title: 'Partner NGO Coordination', path: '/partner', desc: 'Review verified crisis clusters and coordinate partner response offers.' },
  { title: 'Resources & Shortages', path: '/funding', desc: 'Manage inventory, shortage calculations, atomic allocations, and draft grant proposals.' },
  { title: 'Live Impact Feed', path: '/impact-feed', desc: 'Review completed, documented responses across participating communities.' },
]

export default function RoleSelector() {
  const navigate = useNavigate()
  const { isAuthenticated, isDemo, profile, enterDemoMode } = useAuth()

  return (
    <div className="page-container" style={{ maxWidth: '1040px' }}>
      <header style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
        <h1 style={{ fontSize: '2.1rem', margin: '0 0 0.5rem 0', color: 'var(--text-main)' }}>
          KindConnect Operations Platform
        </h1>
        <p style={{ color: 'var(--text-dim)', fontSize: '1rem', maxWidth: '640px', margin: '0 auto 1.25rem auto' }}>
          NGO resource coordination, hybrid AI decision support, crisis mapping, and transparent impact reporting.
        </p>

        {!isAuthenticated ? (
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to="/auth" className="btn-primary" style={{ textDecoration: 'none' }}>
              Sign In or Register
            </Link>
            <button
              type="button"
              onClick={() => {
                enterDemoMode()
                navigate('/dashboard')
              }}
              className="btn-secondary"
            >
              Demo Login (No Auth)
            </button>
          </div>
        ) : (
          <p style={{ fontSize: '0.9rem', color: 'var(--text-dim)', margin: 0 }}>
            Signed in as <strong>{profile?.displayName || profile?.email}</strong>
            {isDemo ? ' (Demo Mode)' : ''} · Role:{' '}
            <strong style={{ textTransform: 'capitalize' }}>{(profile?.role || 'citizen').replace('_', ' ')}</strong>
          </p>
        )}
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1rem' }}>
        {WORKSPACES.map((item) => (
          <button
            key={item.path}
            type="button"
            onClick={() => navigate(item.path)}
            className="card"
            style={{
              padding: '1.25rem',
              textAlign: 'left',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              color: 'var(--text-main)',
              fontFamily: 'inherit',
            }}
          >
            <h2 style={{ fontSize: '1.05rem', margin: 0, color: 'var(--accent-primary)' }}>{item.title}</h2>
            <p style={{ color: 'var(--text-dim)', fontSize: '0.86rem', margin: 0, lineHeight: 1.45 }}>{item.desc}</p>
          </button>
        ))}
      </div>

      <footer style={{ marginTop: '2.5rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-dim)' }}>
        Decision-support tool only — not a replacement for official emergency services or medical triage.
      </footer>
    </div>
  )
}
