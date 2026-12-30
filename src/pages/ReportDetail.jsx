import React, { useState, useEffect } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { db, overrideReportUrgency } from '../firebase'
import { predictImpact } from '../gemini'
import { scoreToLevel } from '../utils/fallbackScore'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ToastContext'
import UrgencyBadge from '../components/UrgencyBadge'
import StatusBadge from '../components/StatusBadge'
import LoadingSpinner from '../components/LoadingSpinner'

export default function ReportDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { isCoordinatorOrAdmin } = useAuth()
  const { showToast } = useToast()

  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [scenario, setScenario] = useState(null)
  const [scenarioLoading, setScenarioLoading] = useState(false)

  const [overrideScore, setOverrideScore] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const [savingOverride, setSavingOverride] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const snap = await getDoc(doc(db, 'reports', id))
        if (!active) return
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() }
          setReport(data)
          setOverrideScore(String(data.urgencyScore ?? ''))
          setScenarioLoading(true)
          const res = await predictImpact(data)
          if (active) setScenario(res)
        } else {
          setReport(null)
        }
      } catch (err) {
        console.error('Error loading report:', err)
      } finally {
        if (active) {
          setLoading(false)
          setScenarioLoading(false)
        }
      }
    }
    load()
    return () => { active = false }
  }, [id])

  const handleOverride = async (e) => {
    e.preventDefault()
    const num = Number(overrideScore)
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      showToast('Score must be between 0 and 100.', 'error')
      return
    }
    if (!overrideReason.trim()) {
      showToast('Provide a coordinator reason for overriding urgency.', 'error')
      return
    }

    setSavingOverride(true)
    try {
      const level = scoreToLevel(num)
      await overrideReportUrgency(id, {
        urgencyScore: Math.round(num),
        urgencyLevel: level,
        reason: overrideReason.trim(),
      })
      setReport((prev) => ({
        ...prev,
        urgencyScore: Math.round(num),
        urgencyLevel: level,
        urgencyOverrideReason: overrideReason.trim(),
        needsHumanReview: false,
      }))
      setOverrideReason('')
      showToast('Urgency override saved and logged.', 'success')
    } catch (err) {
      showToast(err.message || 'Override failed.', 'error')
    } finally {
      setSavingOverride(false)
    }
  }

  if (loading) {
    return (
      <div className="page-container" style={{ textAlign: 'center', paddingTop: '8rem' }}>
        <LoadingSpinner /> Loading report...
      </div>
    )
  }

  if (!report) {
    return (
      <div className="page-container" style={{ maxWidth: '520px', textAlign: 'center' }}>
        <div className="card" style={{ padding: '2rem' }}>
          <h2>Report Not Found</h2>
          <p style={{ color: 'var(--text-dim)' }}>This report does not exist or may have been removed.</p>
          <Link to="/dashboard" className="btn-primary" style={{ textDecoration: 'none' }}>Back to Dashboard</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page-container" style={{ maxWidth: '920px' }}>
      <Link to="/dashboard" style={{ color: 'var(--text-dim)', textDecoration: 'none', display: 'inline-block', marginBottom: '1rem', fontSize: '0.9rem' }}>
        &larr; Back to Dashboard
      </Link>

      <div className="card" style={{ padding: '1.5rem', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', borderBottom: '1px solid var(--border)', paddingBottom: '1rem', marginBottom: '1rem' }}>
          <div>
            <h1 style={{ margin: '0 0 0.25rem 0', fontSize: '1.5rem', textTransform: 'capitalize' }}>
              {report.issueType} Report
            </h1>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>ID: {report.id}</div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <UrgencyBadge level={report.urgencyLevel} score={report.urgencyScore} />
            <StatusBadge status={report.status} />
          </div>
        </div>

        <div className="form-grid-2" style={{ fontSize: '0.9rem', marginBottom: '1rem' }}>
          <div><strong>Location:</strong> {report.location}</div>
          <div><strong>Reported Affected:</strong> {report.affectedCount}</div>
          <div><strong>Severity (self-reported):</strong> {report.severityRaw}/5</div>
          <div><strong>Scoring Method:</strong> {report.scoringMethod || 'pending'} {report.scoringVersion ? `(v${report.scoringVersion})` : ''}</div>
        </div>

        <div style={{ background: 'var(--bg-dark)', padding: '0.9rem', borderRadius: '8px', border: '1px solid var(--border)', marginBottom: '1rem' }}>
          <strong style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-dim)', marginBottom: '0.25rem' }}>DESCRIPTION</strong>
          <p style={{ margin: 0 }}>{report.description}</p>
        </div>

        <div style={{ background: 'var(--bg-dark)', padding: '1rem', borderRadius: '8px', borderLeft: '3px solid var(--accent-primary)', marginBottom: '1rem' }}>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1rem', color: 'var(--accent-primary)' }}>
            Hybrid Urgency Assessment (Decision Support)
          </h3>
          <p style={{ margin: '0 0 0.4rem 0', fontSize: '0.9rem' }}><strong>Summary:</strong> {report.aiSummary || 'Pending'}</p>
          <p style={{ margin: '0 0 0.4rem 0', fontSize: '0.9rem' }}><strong>Recommended Action:</strong> {report.aiActionCategory || 'Pending'}</p>
          <p style={{ margin: '0 0 0.4rem 0', fontSize: '0.88rem', color: 'var(--text-dim)' }}><strong>Reasoning:</strong> {report.aiReason || 'Pending'}</p>
          {report.needsHumanReview && (
            <div style={{ marginTop: '0.5rem', background: 'var(--high-bg)', color: 'var(--high)', padding: '0.45rem 0.7rem', borderRadius: '6px', fontSize: '0.82rem', fontWeight: 600 }}>
              Flagged for immediate coordinator review.
            </div>
          )}
          {Array.isArray(report.missingInfo) && report.missingInfo.length > 0 && (
            <div style={{ marginTop: '0.6rem', fontSize: '0.82rem', color: 'var(--text-dim)' }}>
              <strong>Missing / Uncertain Information:</strong>
              <ul style={{ margin: '0.25rem 0 0 1.2rem', padding: 0 }}>
                {report.missingInfo.map((m, i) => <li key={i}>{m}</li>)}
              </ul>
            </div>
          )}
          {report.urgencyOverrideReason && (
            <div style={{ marginTop: '0.6rem', fontSize: '0.82rem', color: 'var(--low)' }}>
              <strong>Coordinator Override:</strong> {report.urgencyOverrideReason}
            </div>
          )}
        </div>

        {/* Evidence-based scenario */}
        <div style={{ background: 'var(--bg-dark)', padding: '1rem', borderRadius: '8px', borderLeft: '3px solid var(--accent-secondary)', marginBottom: '1rem' }}>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1rem', color: 'var(--accent-secondary)' }}>
            Evidence-Grounded 24-48h Scenario ({scenario?.source || 'loading'})
          </h3>
          {scenarioLoading ? (
            <LoadingSpinner />
          ) : scenario ? (
            <div style={{ fontSize: '0.86rem', display: 'grid', gap: '0.4rem' }}>
              <div><strong>Qualitative Risk Level:</strong> {scenario.riskLevel}</div>
              <div><strong>Scenario Assessment:</strong> {scenario.predictedImpact}</div>
              {Array.isArray(scenario.assumptions) && scenario.assumptions.length > 0 && (
                <div style={{ color: 'var(--text-dim)' }}><strong>Assumptions:</strong> {scenario.assumptions.join(' ')}</div>
              )}
              {Array.isArray(scenario.recommendedActions) && scenario.recommendedActions.length > 0 && (
                <div><strong>Recommended Next Steps:</strong> {scenario.recommendedActions.join(' · ')}</div>
              )}
            </div>
          ) : null}
        </div>

        {isCoordinatorOrAdmin && (
          <form onSubmit={handleOverride} style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem', marginTop: '1rem' }}>
            <h3 style={{ margin: '0 0 0.6rem 0', fontSize: '0.95rem' }}>Coordinator Urgency Override</h3>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="number"
                min="0"
                max="100"
                value={overrideScore}
                onChange={(e) => setOverrideScore(e.target.value)}
                className="form-input"
                style={{ width: '100px' }}
                aria-label="Override urgency score"
                placeholder="0-100"
              />
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                className="form-input"
                style={{ flex: 1, minWidth: '200px' }}
                aria-label="Reason for override"
                placeholder="Reason for overriding score (recorded in audit log)"
              />
              <button type="submit" disabled={savingOverride} className="btn-secondary">
                {savingOverride ? 'Saving...' : 'Apply Override'}
              </button>
            </div>
          </form>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)', flexWrap: 'wrap', gap: '0.75rem' }}>
          {report.status !== 'assigned' && report.status !== 'completed' && report.status !== 'resolved' ? (
            isCoordinatorOrAdmin ? (
              <button onClick={() => navigate(`/match/${id}`)} className="btn-primary">
                Find Qualified Volunteers &rarr;
              </button>
            ) : (
              <span style={{ fontSize: '0.85rem', color: 'var(--text-dim)' }}>Awaiting coordinator assignment.</span>
            )
          ) : (
            <span style={{ color: 'var(--low)', fontWeight: 600, fontSize: '0.9rem' }}>
              Status: {report.status} {report.assignedVolunteerName ? `— assigned to ${report.assignedVolunteerName}` : ''}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
