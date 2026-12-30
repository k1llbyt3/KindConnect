import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { doc, updateDoc } from 'firebase/firestore'
import { db, subscribeToClusters, logAuditEvent } from '../firebase'
import { useToast } from '../components/ToastContext'
import LoadingSpinner from '../components/LoadingSpinner'

export default function PartnerNGO() {
  const { showToast } = useToast()
  const [clusters, setClusters] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    const unsub = subscribeToClusters(
      (data) => { setClusters(data); setLoading(false) },
      (err) => {
        showToast(err.message || 'Could not load clusters.', 'error')
        setLoading(false)
      }
    )
    return () => unsub()
  }, [showToast])

  const handleUpdateCluster = async (clusterId, updates, auditAction) => {
    setBusyId(clusterId)
    try {
      await updateDoc(doc(db, 'clusters', clusterId), updates)
      await logAuditEvent({ action: auditAction, entityType: 'cluster', entityId: clusterId, details: updates })
      showToast('Cluster status updated.', 'success')
    } catch (e) {
      showToast(e.message || 'Failed to update cluster.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="page-container">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Partner NGO Coordination</h1>
          <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-dim)', fontSize: '0.9rem' }}>
            Review candidate crisis clusters and coordinate shared resource commitments.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <Link to="/funding" className="btn-primary" style={{ textDecoration: 'none' }}>Open Resources</Link>
          <Link to="/" className="btn-secondary" style={{ textDecoration: 'none' }}>Home</Link>
        </div>
      </header>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem' }}><LoadingSpinner /> Loading clusters...</div>
      ) : clusters.length === 0 ? (
        <div className="card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-dim)' }}>
          No crisis clusters currently active.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {clusters.map((c) => (
            <div key={c.id} className="card" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div>
                  <h2 style={{ margin: '0 0 0.25rem 0', fontSize: '1.15rem', textTransform: 'capitalize' }}>
                    {c.issueType} Cluster — {c.location}
                  </h2>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-dim)' }}>
                    Urgency: {c.urgencyLevel} · Reported affected: {c.combinedAffectedCount} · Linked reports: {c.reportIds?.length || 0} · Status: <strong>{c.status || 'pending_review'}</strong>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {c.status !== 'confirmed' && c.status !== 'rejected' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleUpdateCluster(c.id, { status: 'confirmed' }, 'confirm_cluster')}
                        className="btn-secondary"
                        style={{ fontSize: '0.8rem' }}
                      >
                        Confirm Cluster
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleUpdateCluster(c.id, { status: 'rejected' }, 'reject_cluster')}
                        className="btn-secondary"
                        style={{ fontSize: '0.8rem' }}
                      >
                        Dismiss
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={c.resourcePledged || busyId === c.id}
                    onClick={() => handleUpdateCluster(c.id, { resourcePledged: true, pledgedAt: new Date().toISOString() }, 'pledge_resources')}
                    className={c.resourcePledged ? 'btn-secondary' : 'btn-primary'}
                    style={{ fontSize: '0.8rem' }}
                  >
                    {c.resourcePledged ? 'Offer Recorded' : 'Offer Resources'}
                  </button>
                </div>
              </div>

              <div style={{ background: 'var(--bg-dark)', padding: '0.75rem', borderRadius: '8px', fontSize: '0.88rem', marginBottom: '0.75rem' }}>
                <strong>Cluster Note:</strong> {c.clusterReason}
              </div>

              {Array.isArray(c.predictedResources) && c.predictedResources.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem' }}>
                  {c.predictedResources.map((res, i) => (
                    <div key={i} style={{ background: 'var(--bg-dark)', padding: '0.65rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.84rem' }}>
                      <div style={{ fontWeight: 700 }}>{res.item}</div>
                      <div>{res.quantity} {res.unit}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>{res.importance} priority</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
