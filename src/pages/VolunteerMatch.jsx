import React, { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { db, updateReport, getVolunteers, getTasks, updateVolunteer, addTask, logAuditEvent } from '../firebase'
import { matchVolunteers, checkVolunteerWellbeing } from '../gemini'
import { useToast } from '../components/ToastContext'
import LoadingSpinner from '../components/LoadingSpinner'

export default function VolunteerMatch() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [report, setReport] = useState(null)
  const [matches, setMatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [assigningId, setAssigningId] = useState(null)
  const [assignedTask, setAssignedTask] = useState(null)

  useEffect(() => {
    let active = true
    const run = async () => {
      try {
        const docSnap = await getDoc(doc(db, 'reports', id))
        if (!docSnap.exists()) {
          if (active) { setError('Report not found.'); setLoading(false) }
          return
        }
        const reportData = { id: docSnap.id, ...docSnap.data() }
        if (active) setReport(reportData)

        const [allVolunteers, allTasks] = await Promise.all([getVolunteers(), getTasks()])
        if (allVolunteers.length === 0) {
          if (active) { setError('No volunteers registered yet.'); setLoading(false) }
          return
        }

        const matched = await matchVolunteers(reportData, allVolunteers, allTasks)
        const volMap = new Map(allVolunteers.map((v) => [String(v.id), v]))

        for (const m of matched) {
          const vol = volMap.get(String(m.volunteerId))
          if (vol) {
            const volTasks = allTasks.filter((t) => String(t.volunteerId) === String(m.volunteerId))
            const risk = await checkVolunteerWellbeing(vol, volTasks, updateVolunteer)
            m.workloadRisk = risk.workloadRisk
            m.workloadReason = risk.reason
            m.ownerUid = vol.ownerUid || null
          }
        }

        if (active) setMatches(matched)
      } catch (err) {
        console.error('Matching error:', err)
        if (active) setError('Error while matching volunteers.')
      } finally {
        if (active) setLoading(false)
      }
    }
    run()
    return () => { active = false }
  }, [id])

  const handleAssign = async (match) => {
    if (report?.status === 'assigned') {
      showToast('This report already has an assigned task.', 'info')
      return
    }
    setAssigningId(match.volunteerId)
    try {
      const taskId = await addTask({
        reportId: report.id,
        volunteerId: String(match.volunteerId),
        volunteerUid: match.ownerUid || null,
        volunteerName: match.volunteerName,
        reportSummary: report.aiSummary || report.description || 'Assigned task',
        reportLocation: report.location,
        issueType: report.issueType,
        urgencyLevel: report.urgencyLevel || 'Medium',
        status: 'assigned',
      })

      await updateReport(report.id, {
        status: 'assigned',
        assignedTaskId: taskId,
        assignedVolunteerId: match.volunteerId,
        assignedVolunteerName: match.volunteerName,
      })

      await logAuditEvent({
        action: 'assign_task',
        entityType: 'task',
        entityId: taskId,
        details: { reportId: report.id, volunteerId: match.volunteerId, matchScore: match.matchScore },
      })

      setAssignedTask({ taskId, volunteerName: match.volunteerName })
      showToast(`Task assigned to ${match.volunteerName}.`, 'success')
    } catch (err) {
      showToast(err.message || 'Failed to assign volunteer.', 'error')
    } finally {
      setAssigningId(null)
    }
  }

  if (assignedTask) {
    return (
      <div className="page-container" style={{ maxWidth: '580px', textAlign: 'center' }}>
        <div className="card" style={{ padding: '2rem' }}>
          <h2 style={{ color: 'var(--low)', marginTop: 0 }}>Task Assigned</h2>
          <p>Assigned to <strong>{assignedTask.volunteerName}</strong>.</p>
          <p style={{ background: 'var(--bg-dark)', padding: '0.75rem', borderRadius: '8px', fontFamily: 'monospace', wordBreak: 'break-all' }}>
            {assignedTask.taskId}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', marginTop: '1.25rem' }}>
            <button onClick={() => { navigator.clipboard.writeText(assignedTask.taskId); showToast('Task ID copied.', 'success') }} className="btn-primary">Copy Task ID</button>
            <button onClick={() => navigate('/dashboard')} className="btn-secondary">Dashboard</button>
          </div>
        </div>
      </div>
    )
  }

  if (loading) {
    return <div className="page-container" style={{ textAlign: 'center', paddingTop: '8rem' }}><LoadingSpinner /> Ranking eligible volunteers...</div>
  }

  if (error) {
    return (
      <div className="page-container" style={{ maxWidth: '520px', textAlign: 'center' }}>
        <div className="card" style={{ padding: '2rem' }}>
          <p style={{ color: 'var(--critical)' }}>{error}</p>
          <Link to={`/report/${id}`} className="btn-secondary" style={{ textDecoration: 'none' }}>Back to Report</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page-container" style={{ maxWidth: '920px' }}>
      <Link to={`/report/${id}`} style={{ color: 'var(--text-dim)', textDecoration: 'none', display: 'inline-block', marginBottom: '1rem' }}>
        &larr; Back to Report
      </Link>
      <header style={{ marginBottom: '1.25rem' }}>
        <h1 style={{ margin: '0 0 0.25rem 0', fontSize: '1.65rem' }}>Volunteer Matching</h1>
        <p style={{ margin: 0, color: 'var(--text-dim)', fontSize: '0.9rem' }}>
          Weighted ranking (Skills 35% · Proximity 25% · Availability 15% · Reliability 15% · Workload 10%). Coordinator approval required before assignment.
        </p>
      </header>

      {matches.length === 0 ? (
        <div className="card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-dim)' }}>
          No eligible volunteers are currently available for this specialized category or workload limit.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {matches.map((m) => (
            <div key={m.volunteerId} className="card" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0 }}>{m.volunteerName}</h3>
                    <span className="status-tag" style={{ background: 'rgba(99, 102, 241, 0.12)', color: 'var(--accent-primary)' }}>
                      Score: {m.matchScore}/100
                    </span>
                    {m.workloadRisk && (
                      <span
                        className="status-tag"
                        style={{
                          background: m.workloadRisk === 'Red' ? 'var(--critical-bg)' : m.workloadRisk === 'Yellow' ? 'var(--high-bg)' : 'var(--low-bg)',
                          color: m.workloadRisk === 'Red' ? 'var(--critical)' : m.workloadRisk === 'Yellow' ? 'var(--high)' : 'var(--low)',
                        }}
                      >
                        Workload: {m.workloadRisk}
                      </span>
                    )}
                  </div>
                  <p style={{ margin: '0.4rem 0', fontSize: '0.86rem', color: 'var(--text-dim)' }}>{m.matchReason}</p>
                  {m.breakdown && (
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                      <span>Skills: {m.breakdown.skills.score}</span>
                      <span>Proximity: {m.breakdown.proximity.score} ({m.breakdown.proximity.detail})</span>
                      <span>Reliability: {m.breakdown.reliability.score}</span>
                      <span>Workload: {m.breakdown.workload.score} ({m.breakdown.workload.detail})</span>
                    </div>
                  )}
                  {m.workloadRisk && m.workloadRisk !== 'Green' && (
                    <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.8rem', color: m.workloadRisk === 'Red' ? 'var(--critical)' : 'var(--high)' }}>
                      {m.workloadReason} (Operational indicator only.)
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleAssign(m)}
                  disabled={assigningId === m.volunteerId}
                  className="btn-primary"
                >
                  {assigningId === m.volunteerId ? 'Assigning...' : 'Approve & Assign'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
