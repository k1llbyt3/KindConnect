import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { getTasksForVolunteer, updateTask, updateReport, db } from '../firebase'
import { generateTaskBrief, generateImpactStatement } from '../gemini'
import { toDateSafe } from '../utils/urgencyHelpers'
import { useToast } from '../components/ToastContext'
import TaskCard from '../components/TaskCard'
import LoadingSpinner from '../components/LoadingSpinner'

export default function MyTasks() {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const navigate = useNavigate()
  const { showToast } = useToast()

  useEffect(() => {
    const volunteerId = localStorage.getItem('volunteerId')
    if (!volunteerId) {
      navigate('/register')
      return
    }

    const unsubscribe = getTasksForVolunteer(
      volunteerId,
      (fetchedTasks) => {
        setTasks(fetchedTasks || [])
        setLoading(false)
      },
      (err) => {
        setError(err.message || 'Unable to load assigned tasks.')
        setLoading(false)
      }
    )
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe()
    }
  }, [navigate])

  const handleUpdateStatus = async (taskId, newStatus, reportId, extraFields = {}) => {
    try {
      const finalFields = { status: newStatus, ...extraFields }
      const task = tasks.find((t) => t.id === taskId)

      if (newStatus === 'accepted' && task && !task.taskBrief) {
        const volunteerId = localStorage.getItem('volunteerId')
        if (volunteerId) {
          const volSnap = await getDoc(doc(db, 'volunteers', volunteerId))
          if (volSnap.exists()) {
            const brief = await generateTaskBrief(task, volSnap.data())
            if (brief) finalFields.taskBrief = brief
          }
        }
      } else if (newStatus === 'completed' && task && !task.impactStatement) {
        const created = toDateSafe(task.createdAt)
        const hours = created ? Math.max(0, (Date.now() - created.getTime()) / 3600_000).toFixed(1) : null
        if (hours !== null) finalFields.hoursToComplete = Number(hours)
        finalFields.completedAt = new Date().toISOString()

        const impact = await generateImpactStatement({
          ...task,
          ...finalFields,
          completionNote: extraFields.completionNote || 'Task completed',
        })
        if (impact) finalFields.impactStatement = impact
      }

      await updateTask(taskId, finalFields)
      if (newStatus === 'completed' && reportId) {
        await updateReport(reportId, { status: 'completed' }).catch(() => {})
      }
      showToast(`Task updated to ${newStatus.replace('_', ' ')}.`, 'success')
    } catch (err) {
      showToast(err.message || 'Failed to update task status.', 'error')
    }
  }

  if (loading) {
    return <div className="page-container" style={{ textAlign: 'center', paddingTop: '8rem' }}><LoadingSpinner /> Loading tasks...</div>
  }

  return (
    <div className="page-container">
      <header style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ margin: 0, fontSize: '1.75rem' }}>My Tasks</h1>
        <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-dim)' }}>Accept assignments and record completion evidence.</p>
      </header>

      {error && (
        <div role="alert" className="card" style={{ padding: '1rem', color: 'var(--critical)', marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-dim)' }}>
          No active tasks assigned yet.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1.25rem', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} onUpdateStatus={handleUpdateStatus} />
          ))}
        </div>
      )}
    </div>
  )
}
