import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { addReport, updateReport, getReports, db } from '../firebase'
import { collection, addDoc, serverTimestamp } from 'firebase/firestore'
import { scoreUrgency, detectReportCluster, predictResourceNeeds } from '../gemini'
import { ISSUE_TYPES } from '../utils/constants'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ToastContext'
import CrisisMap from '../components/CrisisMap'
import LoadingSpinner from '../components/LoadingSpinner'

export default function SubmitReport() {
  const navigate = useNavigate()
  const { user, profile } = useAuth()
  const { showToast } = useToast()

  const [formData, setFormData] = useState({
    name: profile?.displayName || '',
    issueType: '',
    customIssueType: '',
    description: '',
    location: '',
    severityRaw: '',
    affectedCount: '',
    protectLocation: true,
  })
  const [selectedCoords, setSelectedCoords] = useState(null)
  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitResult, setSubmitResult] = useState(null)

  const validate = () => {
    const newErrors = {}
    if (!formData.name.trim()) newErrors.name = 'Reporter name is required.'
    if (!formData.issueType) newErrors.issueType = 'Select an issue category.'
    if (formData.issueType === 'other' && !formData.customIssueType.trim()) {
      newErrors.customIssueType = 'Please specify the issue category.'
    }
    const descLen = formData.description.trim().length
    if (descLen < 20) newErrors.description = 'Description must be at least 20 characters.'
    if (descLen > 800) newErrors.description = 'Description must not exceed 800 characters.'
    if (!formData.location.trim()) newErrors.location = 'Location description is required.'
    if (!formData.severityRaw) newErrors.severityRaw = 'Select a severity rating (1-5).'
    const count = Number(formData.affectedCount)
    if (!Number.isInteger(count) || count < 1) newErrors.affectedCount = 'Enter a positive whole number.'
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
      ...(name === 'issueType' && value !== 'other' ? { customIssueType: '' } : {}),
    }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: null }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate() || isSubmitting) return

    setIsSubmitting(true)
    try {
      const reportPayload = {
        submittedBy: formData.name.trim(),
        reporterUid: user?.uid || 'anonymous',
        issueType: formData.issueType === 'other' ? formData.customIssueType.trim() : formData.issueType,
        description: formData.description.trim(),
        location: formData.location.trim(),
        severityRaw: Number(formData.severityRaw),
        affectedCount: Number(formData.affectedCount),
        protectLocation: formData.protectLocation,
        coordinates: selectedCoords || null,
        lat: selectedCoords?.lat ?? null,
        lng: selectedCoords?.lng ?? null,
        photoUrl: null,
      }

      const docId = await addReport(reportPayload)
      const assessment = await scoreUrgency(reportPayload)
      const finalUpdate = {
        aiStatus: 'done',
        urgencyScore: assessment.urgencyScore,
        urgencyLevel: assessment.urgencyLevel,
        aiSummary: assessment.aiSummary,
        aiActionCategory: assessment.aiActionCategory,
        aiReason: assessment.aiReason,
        scoringMethod: assessment.scoringMethod,
        scoringVersion: assessment.scoringVersion,
        needsHumanReview: Boolean(assessment.needsHumanReview),
        missingInfo: assessment.missingInfo || [],
        factors: assessment.factors || [],
      }

      let clusterWarning = null
      try {
        const allReports = await getReports()
        const recentOpen = allReports.filter((r) => r.status === 'open' && r.id !== docId)
        const clusterRes = await detectReportCluster({ id: docId, ...reportPayload, ...finalUpdate }, recentOpen)
        if (clusterRes?.clusterFound && clusterRes.matchedReportIds?.length > 0) {
          clusterWarning = clusterRes
          finalUpdate.duplicateWarning = Boolean(clusterRes.duplicateWarning)
          finalUpdate.clusterCandidateIds = clusterRes.matchedReportIds
          finalUpdate.clusterReason = clusterRes.clusterReason

          const resources = await predictResourceNeeds(reportPayload.issueType, clusterRes.combinedAffectedCount)
          const clusterRef = await addDoc(collection(db, 'clusters'), {
            createdAt: serverTimestamp(),
            reportIds: [docId, ...clusterRes.matchedReportIds],
            combinedAffectedCount: clusterRes.combinedAffectedCount,
            issueType: reportPayload.issueType,
            location: reportPayload.location,
            urgencyLevel: assessment.urgencyLevel,
            clusterReason: clusterRes.clusterReason,
            predictedResources: resources,
            status: 'pending_review',
          })
          finalUpdate.clusterId = clusterRef.id
          finalUpdate.isClusterPrimary = true
          finalUpdate.combinedAffectedCount = clusterRes.combinedAffectedCount
        }
      } catch (clusterErr) {
        console.warn('Cluster check skipped:', clusterErr.message)
      }

      await updateReport(docId, finalUpdate)
      setSubmitResult({ id: docId, assessment, clusterWarning })
      showToast('Report submitted and assessed.', 'success')
    } catch (err) {
      console.error('Error submitting report:', err)
      showToast(err.message || 'Failed to submit report.', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (submitResult) {
    return (
      <div className="page-container" style={{ maxWidth: '640px', textAlign: 'center' }}>
        <div className="card" style={{ padding: '2rem' }}>
          <h2 style={{ color: 'var(--low)', marginTop: 0 }}>Report Submitted</h2>
          <p style={{ color: 'var(--text-dim)' }}>
            Reference ID: <code style={{ fontFamily: 'monospace' }}>{submitResult.id}</code>
          </p>
          <p style={{ margin: '1rem 0' }}>
            Initial Assessment: <strong>{submitResult.assessment.urgencyLevel}</strong> (Score {submitResult.assessment.urgencyScore}/100 · {submitResult.assessment.scoringMethod})
          </p>
          {submitResult.clusterWarning && (
            <div style={{ background: 'var(--high-bg)', color: 'var(--high)', padding: '0.75rem', borderRadius: '8px', fontSize: '0.86rem', marginBottom: '1rem', textAlign: 'left' }}>
              <strong>Potential related/duplicate incident flagged for coordinator review:</strong> {submitResult.clusterWarning.clusterReason}
            </div>
          )}
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', marginTop: '1.5rem' }}>
            <button onClick={() => navigate(`/report/${submitResult.id}`)} className="btn-primary">View Report</button>
            <button onClick={() => navigate('/dashboard')} className="btn-secondary">Open Dashboard</button>
            <button onClick={() => { setSubmitResult(null); setSelectedCoords(null) }} className="btn-secondary">Submit Another</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page-container" style={{ maxWidth: '920px' }}>
      <header style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Submit Incident Report</h1>
          <p style={{ margin: '0.25rem 0 0 0', color: 'var(--text-dim)', fontSize: '0.9rem' }}>
            Provide factual details so coordinators can prioritize and verify the response.
          </p>
        </div>
        <button type="button" onClick={() => navigate(-1)} className="btn-secondary">&larr; Back</button>
      </header>

      <div className="card" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <form onSubmit={handleSubmit} className="form-grid-2">
          <div>
            <label htmlFor="report-name" className="form-label">Reporter Name *</label>
            <input id="report-name" name="name" value={formData.name} onChange={handleChange} className="form-input" placeholder="Full name" />
            {errors.name && <small style={{ color: 'var(--critical)' }}>{errors.name}</small>}
          </div>

          <div>
            <label htmlFor="report-type" className="form-label">Issue Category *</label>
            <select id="report-type" name="issueType" value={formData.issueType} onChange={handleChange} className="form-input">
              <option value="">Select category</option>
              {ISSUE_TYPES.map((t) => (
                <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
              ))}
            </select>
            {errors.issueType && <small style={{ color: 'var(--critical)' }}>{errors.issueType}</small>}
          </div>

          {formData.issueType === 'other' && (
            <div style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="report-custom-type" className="form-label">Specify Issue Category *</label>
              <input id="report-custom-type" name="customIssueType" value={formData.customIssueType} onChange={handleChange} className="form-input" />
              {errors.customIssueType && <small style={{ color: 'var(--critical)' }}>{errors.customIssueType}</small>}
            </div>
          )}

          <div style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="report-desc" className="form-label">Description * ({formData.description.trim().length}/800)</label>
            <textarea
              id="report-desc"
              name="description"
              value={formData.description}
              onChange={handleChange}
              className="form-input"
              style={{ minHeight: '96px', resize: 'vertical' }}
              placeholder="Describe what happened, immediate risks, and resource needs (min 20 chars)."
            />
            {errors.description && <small style={{ color: 'var(--critical)' }}>{errors.description}</small>}
          </div>

          <div>
            <label htmlFor="report-location" className="form-label">Location Description *</label>
            <input id="report-location" name="location" value={formData.location} onChange={handleChange} className="form-input" placeholder="Neighborhood, landmark, or area" />
            {errors.location && <small style={{ color: 'var(--critical)' }}>{errors.location}</small>}
          </div>

          <div>
            <label htmlFor="report-affected" className="form-label">Estimated People Affected *</label>
            <input id="report-affected" type="number" min="1" name="affectedCount" value={formData.affectedCount} onChange={handleChange} className="form-input" placeholder="e.g. 25" />
            {errors.affectedCount && <small style={{ color: 'var(--critical)' }}>{errors.affectedCount}</small>}
          </div>

          <fieldset style={{ gridColumn: '1 / -1', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.75rem 1rem', margin: 0 }}>
            <legend style={{ fontSize: '0.86rem', fontWeight: 600, padding: '0 0.35rem' }}>Self-Reported Severity *</legend>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem' }}>
              {[1, 2, 3, 4, 5].map((val) => (
                <label key={val} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                  <input type="radio" name="severityRaw" value={val} checked={formData.severityRaw === String(val)} onChange={handleChange} />
                  {val} {val === 1 ? '(Minor)' : val === 5 ? '(Critical)' : ''}
                </label>
              ))}
            </div>
            {errors.severityRaw && <small style={{ color: 'var(--critical)', display: 'block', marginTop: '0.35rem' }}>{errors.severityRaw}</small>}
          </fieldset>

          <div style={{ gridColumn: '1 / -1' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.88rem' }}>
              <input type="checkbox" name="protectLocation" checked={formData.protectLocation} onChange={handleChange} />
              Protect exact coordinates on shared map (display approximate location only)
            </label>
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            <CrisisMap
              selectable
              selectedCoords={selectedCoords}
              onSelectCoords={setSelectedCoords}
              height={260}
            />
            {selectedCoords && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem', fontSize: '0.82rem', color: 'var(--text-dim)' }}>
                <span>Selected: {selectedCoords.lat}, {selectedCoords.lng}</span>
                <button type="button" onClick={() => setSelectedCoords(null)} className="btn-secondary" style={{ padding: '0.2rem 0.55rem', fontSize: '0.78rem' }}>
                  Clear Pin
                </button>
              </div>
            )}
          </div>

          <button type="submit" disabled={isSubmitting} className="btn-primary" style={{ gridColumn: '1 / -1', padding: '0.75rem' }}>
            {isSubmitting ? <><LoadingSpinner /> Submitting &amp; Assessing...</> : 'Submit Report'}
          </button>
        </form>
      </div>
    </div>
  )
}
