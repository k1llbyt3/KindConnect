import React from 'react'
import { Navigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import LoadingSpinner from './LoadingSpinner'

export default function ProtectedRoute({ children, allowedRoles = null }) {
  const { isAuthenticated, role, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="page-container" style={{ textAlign: 'center', paddingTop: '8rem' }}>
        <LoadingSpinner /> Checking session...
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" state={{ from: location.pathname }} replace />
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    return (
      <div className="page-container" style={{ maxWidth: '600px', textAlign: 'center' }}>
        <div className="card" style={{ padding: '2.5rem' }}>
          <h2 style={{ color: 'var(--critical)', marginTop: 0 }}>Access Restricted</h2>
          <p style={{ color: 'var(--text-dim)', marginBottom: '1.5rem' }}>
            Your current role (<strong>{role || 'unassigned'}</strong>) does not have permission to open this workspace.
            Role elevation must be granted by an administrator in Firestore.
          </p>
          <Link to="/" className="btn-primary" style={{ display: 'inline-block', textDecoration: 'none' }}>
            Back to Home
          </Link>
        </div>
      </div>
    )
  }

  return children
}
