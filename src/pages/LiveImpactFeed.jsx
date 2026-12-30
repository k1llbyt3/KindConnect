import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { subscribeToTasks } from '../firebase'
import LoadingSpinner from '../components/LoadingSpinner'

export default function LiveImpactFeed() {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    const unsub = subscribeToTasks(
      (data) => { setTasks(data || []); setLoading(false) },
      (err) => { setError(err.message); setLoading(false) }
    )
    return () => unsub()
  }, [])

  const impactTasks = useMemo(() => {
    const seen = new Set()
    return tasks
      .filter((t) => t.status === 'completed' && t.impactStatement)
      .filter((t) => {
        if (seen.has(t.impactStatement)) return false
        seen.add(t.impactStatement)
        return true
      })
  }, [tasks])

  return (
    <div className="page-container" style={{ maxWidth: '840px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Live Impact Feed</h1>
          <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-dim)', fontSize: '0.9rem' }}>
            Completed tasks and draft impact statements recorded in Firestore.
          </p>
        </div>
        <Link to="/" className="btn-secondary" style={{ textDecoration: 'none' }}>&larr; Home</Link>
      </header>

      {error && (
        <div role="status" className="card" style={{ padding: '1rem', marginBottom: '1rem', color: 'var(--text-dim)' }}>
          Sign in to view live records ({error}).
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem' }}><LoadingSpinner /> Loading impact records...</div>
      ) : impactTasks.length === 0 ? (
        <div className="card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-dim)' }}>
          No completed impact records are available yet.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {impactTasks.map((t) => (
            <article key={t.id} className="card" style={{ padding: '1.25rem', borderLeft: '4px solid var(--low)' }}>
              <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.98rem', lineHeight: 1.55 }}>{t.impactStatement}</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-dim)', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span>Volunteer: {t.volunteerName || 'Recorded responder'}</span>
                <span>Area: {t.reportLocation || 'Unspecified'}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
