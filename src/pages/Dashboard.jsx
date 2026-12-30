import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  subscribeToReports,
  subscribeToTasks,
  subscribeToClusters,
  subscribeToVolunteers,
  subscribeToResources,
  subscribeToResourceRequests,
} from '../firebase'
import { useAuth } from '../context/AuthContext'
import { ISSUE_TYPES } from '../utils/constants'
import { reportsToCsv } from '../utils/analytics'
import CrisisMap from '../components/CrisisMap'
import ImpactAnalytics from '../components/ImpactAnalytics'
import UrgencyBadge from '../components/UrgencyBadge'
import StatusBadge from '../components/StatusBadge'
import LoadingSpinner from '../components/LoadingSpinner'

export default function Dashboard() {
  const { isCoordinatorOrAdmin, isPartnerOrCoordinator } = useAuth()
  const [reports, setReports] = useState([])
  const [tasks, setTasks] = useState([])
  const [clusters, setClusters] = useState([])
  const [volunteers, setVolunteers] = useState([])
  const [inventory, setInventory] = useState([])
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [filterType, setFilterType] = useState('All')
  const [filterUrgency, setFilterUrgency] = useState('All')
  const [filterStatus, setFilterStatus] = useState('All')
  const [activeTab, setActiveTab] = useState('operations')

  useEffect(() => {
    const unsubs = []
    unsubs.push(
      subscribeToReports(
        (data) => { setReports(data); setLoading(false) },
        (err) => { setLoadError(err.message); setLoading(false) }
      )
    )
    unsubs.push(subscribeToTasks(setTasks))
    unsubs.push(subscribeToClusters(setClusters))
    unsubs.push(subscribeToVolunteers(setVolunteers))
    unsubs.push(subscribeToResourceRequests(setRequests))
    if (isPartnerOrCoordinator) {
      unsubs.push(subscribeToResources(setInventory))
    }
    return () => {
      for (const u of unsubs) if (typeof u === 'function') u()
    }
  }, [isPartnerOrCoordinator])

  const filteredReports = useMemo(() => {
    return reports
      .filter((r) => {
        if (filterType !== 'All' && r.issueType !== filterType) return false
        if (filterUrgency !== 'All' && r.urgencyLevel !== filterUrgency) return false
        if (filterStatus !== 'All' && r.status !== filterStatus) return false
        return true
      })
      .sort((a, b) => (b.urgencyScore ?? -1) - (a.urgencyScore ?? -1))
  }, [reports, filterType, filterUrgency, filterStatus])

  const recentImpact = useMemo(() => {
    return tasks
      .filter((t) => t.status === 'completed' && t.impactStatement)
      .slice(0, 6)
  }, [tasks])

  const handleExportCsv = () => {
    const csv = reportsToCsv(filteredReports)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kindconnect-reports-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page-container">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border)' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Operations Dashboard</h1>
          <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-dim)', fontSize: '0.9rem' }}>
            Real-time triage queue, crisis intelligence map, and impact analytics.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setActiveTab('operations')} className={activeTab === 'operations' ? 'btn-primary' : 'btn-secondary'}>
            Map &amp; Triage
          </button>
          <button type="button" onClick={() => setActiveTab('analytics')} className={activeTab === 'analytics' ? 'btn-primary' : 'btn-secondary'}>
            Impact Analytics
          </button>
          <button type="button" onClick={handleExportCsv} className="btn-secondary">
            Export CSV
          </button>
        </div>
      </header>

      {loadError && (
        <div role="alert" className="card" style={{ padding: '1rem', marginBottom: '1rem', color: 'var(--critical)', borderColor: 'var(--critical)' }}>
          Could not load live data from Firestore: {loadError}
        </div>
      )}

      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center' }}>
          <LoadingSpinner /> Loading operational data...
        </div>
      ) : activeTab === 'analytics' ? (
        <ImpactAnalytics
          reports={reports}
          tasks={tasks}
          volunteers={volunteers}
          inventory={inventory}
          requests={requests}
        />
      ) : (
        <>
          <div style={{ marginBottom: '1.5rem' }}>
            <CrisisMap
              reports={filteredReports}
              clusters={clusters}
              volunteers={volunteers}
              showVolunteerAggregate={isCoordinatorOrAdmin}
              height={360}
            />
          </div>

          <div className="admin-grid">
            <div className="card" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                <select aria-label="Filter by issue type" value={filterType} onChange={(e) => setFilterType(e.target.value)} className="form-input" style={{ width: 'auto' }}>
                  <option value="All">All Types</option>
                  {ISSUE_TYPES.map((t) => (
                    <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                  ))}
                </select>
                <select aria-label="Filter by urgency" value={filterUrgency} onChange={(e) => setFilterUrgency(e.target.value)} className="form-input" style={{ width: 'auto' }}>
                  <option value="All">All Urgencies</option>
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
                <select aria-label="Filter by status" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="form-input" style={{ width: 'auto' }}>
                  <option value="All">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="assigned">Assigned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div className="reports-table-container">
                <table>
                  <thead>
                    <tr>
                      <th>Urgency</th>
                      <th>Category</th>
                      <th>Location</th>
                      <th>Affected</th>
                      <th>Summary</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReports.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <UrgencyBadge level={r.urgencyLevel} score={r.urgencyScore} />
                          {r.needsHumanReview && (
                            <div style={{ fontSize: '0.7rem', color: 'var(--high)', fontWeight: 600, marginTop: '0.2rem' }}>
                              Review required
                            </div>
                          )}
                        </td>
                        <td style={{ textTransform: 'capitalize' }}>
                          {r.issueType}
                          {r.clusterId && <div style={{ fontSize: '0.7rem', color: 'var(--accent-primary)', fontWeight: 600 }}>CLUSTER</div>}
                          {r.duplicateWarning && <div style={{ fontSize: '0.7rem', color: 'var(--high)', fontWeight: 600 }}>POSSIBLE DUPLICATE</div>}
                        </td>
                        <td>{r.location}</td>
                        <td>{r.clusterId ? `${r.combinedAffectedCount ?? r.affectedCount}*` : r.affectedCount}</td>
                        <td>{r.aiSummary || r.description?.slice(0, 70)}</td>
                        <td><StatusBadge status={r.status} /></td>
                        <td>
                          <Link to={`/report/${r.id}`} className="btn-secondary" style={{ textDecoration: 'none', padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}>
                            View
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredReports.length === 0 && (
                  <p style={{ color: 'var(--text-dim)', textAlign: 'center', padding: '1.5rem 0' }}>
                    No reports match the current filters.
                  </p>
                )}
              </div>
            </div>

            <aside style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="card" style={{ padding: '1rem' }}>
                <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1rem' }}>Active Clusters ({clusters.length})</h3>
                {clusters.length === 0 ? (
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-dim)', margin: 0 }}>No crisis clusters detected yet.</p>
                ) : (
                  <div style={{ display: 'grid', gap: '0.6rem' }}>
                    {clusters.slice(0, 4).map((c) => (
                      <div key={c.id} style={{ padding: '0.65rem', background: 'var(--bg-dark)', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.82rem' }}>
                        <strong style={{ textTransform: 'capitalize' }}>{c.issueType}</strong> — {c.location}
                        <div style={{ color: 'var(--text-dim)', marginTop: '0.15rem' }}>
                          {c.reportIds?.length || 0} reports · {c.combinedAffectedCount} affected
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card" style={{ padding: '1rem' }}>
                <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1rem' }}>Recent Impact Notes</h3>
                {recentImpact.length === 0 ? (
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-dim)', margin: 0 }}>No completed tasks with impact statements yet.</p>
                ) : (
                  <div style={{ display: 'grid', gap: '0.5rem' }}>
                    {recentImpact.map((t) => (
                      <div key={t.id} style={{ padding: '0.65rem', background: 'var(--bg-dark)', borderRadius: '8px', borderLeft: '3px solid var(--low)', fontSize: '0.82rem' }}>
                        {t.impactStatement}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
