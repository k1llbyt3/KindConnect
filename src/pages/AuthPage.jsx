import React, { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ToastContext'
import { ROLES } from '../utils/constants'
import LoadingSpinner from '../components/LoadingSpinner'

export default function AuthPage() {
  const { login, register, enterDemoMode, isAuthenticated, isDemo, profile, logout } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = location.state?.from || '/'

  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState(ROLES.CITIZEN)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!email.trim() || !password.trim()) {
      setError('Email and password are required.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setSubmitting(true)
    try {
      if (mode === 'signin') {
        await login({ email: email.trim(), password })
        showToast('Signed in successfully.', 'success')
      } else {
        await register({
          email: email.trim(),
          password,
          displayName: displayName.trim(),
          role,
        })
        showToast('Account created.', 'success')
      }
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(err.message?.replace('Firebase: ', '') || 'Authentication failed.')
    } finally {
      setSubmitting(false)
    }
  }

  if (isAuthenticated) {
    return (
      <div className="page-container" style={{ maxWidth: '520px', textAlign: 'center' }}>
        <div className="card" style={{ padding: '2rem' }}>
          <h2 style={{ marginTop: 0 }}>Signed In</h2>
          <p style={{ color: 'var(--text-dim)' }}>
            Account: <strong>{profile?.email || 'Authenticated user'}</strong><br />
            Role: <strong style={{ textTransform: 'capitalize' }}>{(profile?.role || 'citizen').replace('_', ' ')}</strong>
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', marginTop: '1.5rem' }}>
            <Link to="/" className="btn-primary" style={{ textDecoration: 'none' }}>Go Home</Link>
            <button onClick={logout} className="btn-secondary">Sign Out</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page-container" style={{ maxWidth: '480px' }}>
      <div className="card" style={{ padding: '2rem' }}>
        <h1 className="gradient-text" style={{ marginTop: 0, fontSize: '1.75rem', textAlign: 'center' }}>
          {mode === 'signin' ? 'Sign In to KindConnect' : 'Create Account'}
        </h1>
        <p style={{ color: 'var(--text-dim)', textAlign: 'center', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
          Authentication is enforced by Firebase Auth and Firestore Security Rules.
        </p>

        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem' }} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => { setMode('signin'); setError('') }}
            className={mode === 'signin' ? 'btn-primary' : 'btn-secondary'}
            style={{ flex: 1 }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => { setMode('signup'); setError('') }}
            className={mode === 'signup' ? 'btn-primary' : 'btn-secondary'}
            style={{ flex: 1 }}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1rem' }}>
          {mode === 'signup' && (
            <>
              <div>
                <label htmlFor="auth-name" className="form-label">Full Name</label>
                <input
                  id="auth-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="form-input"
                  placeholder="Your name"
                />
              </div>
              <div>
                <label htmlFor="auth-role" className="form-label">Account Role</label>
                <select
                  id="auth-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="form-input"
                >
                  <option value={ROLES.CITIZEN}>Citizen / Field Reporter</option>
                  <option value={ROLES.VOLUNTEER}>Volunteer</option>
                </select>
                <small style={{ color: 'var(--text-dim)', display: 'block', marginTop: '0.3rem' }}>
                  Coordinator, Partner NGO, and Admin roles can only be assigned by an administrator.
                </small>
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-email" className="form-label">Email Address</label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="form-input"
              placeholder="you@example.org"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="form-label">Password</label>
            <input
              id="auth-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="form-input"
              placeholder="At least 6 characters"
            />
          </div>

          {error && (
            <div role="alert" style={{ color: 'var(--critical)', background: 'var(--critical-bg)', padding: '0.75rem', borderRadius: '8px', fontSize: '0.875rem' }}>
              {error}
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn-primary" style={{ marginTop: '0.25rem' }}>
            {submitting ? <><LoadingSpinner /> Processing...</> : mode === 'signin' ? 'Sign In' : 'Create Account'}
          </button>

          <button
            type="button"
            onClick={() => {
              enterDemoMode(ROLES.COORDINATOR)
              showToast('Entered Demo Mode (no login required).', 'info')
              navigate(redirectTo === '/auth' ? '/dashboard' : redirectTo, { replace: true })
            }}
            className="btn-secondary"
            style={{ width: '100%' }}
          >
            Continue with Demo Login (No Auth)
          </button>
        </form>
      </div>
    </div>
  )
}
