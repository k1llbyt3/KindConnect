import React from 'react'
import { useNavigate } from 'react-router-dom'
import UrgencyBadge from './UrgencyBadge'
import StatusBadge from './StatusBadge'
import LoadingSpinner from './LoadingSpinner'
import { getRelativeTime } from '../utils/urgencyHelpers'

export default function ReportCard({ report }) {
  const navigate = useNavigate()
  const isCritical = report.urgencyLevel === 'Critical'
  const isPending = report.aiStatus === 'pending'

  return (
    <article
      className="card"
      onClick={() => navigate(`/report/${report.id}`)}
      style={{
        padding: '1.25rem',
        marginBottom: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        cursor: 'pointer',
        borderLeft: isCritical ? '4px solid var(--critical)' : undefined,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <UrgencyBadge level={report.urgencyLevel} score={report.urgencyScore} />
          <span style={{ fontWeight: '700', fontSize: '1rem', color: 'var(--text-main)', textTransform: 'capitalize' }}>
            {report.issueType}
          </span>
        </div>
        <StatusBadge status={report.status} />
      </div>

      <div style={{ color: 'var(--text-dim)', fontSize: '0.875rem' }}>
        <strong>Location:</strong> {report.location || 'Unspecified'}
      </div>

      <div style={{ background: 'var(--bg-dark)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.9rem' }}>
        {isPending ? (
          <span style={{ color: 'var(--text-dim)', fontStyle: 'italic', display: 'inline-flex', alignItems: 'center' }}>
            <LoadingSpinner /> Assessment pending...
          </span>
        ) : (
          <span style={{ color: 'var(--text-main)' }}>{report.aiSummary || report.description}</span>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: 'var(--text-dim)' }}>
        <span>{report.affectedCount || 0} people reported affected</span>
        <span>{getRelativeTime(report.createdAt)}</span>
      </div>
    </article>
  )
}
