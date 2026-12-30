import React from 'react'
import { getUrgencyColor } from '../utils/urgencyHelpers'

export default function UrgencyBadge({ level, score }) {
  const safeLevel = level || 'Pending'
  const palette = getUrgencyColor(safeLevel)

  return (
    <span
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
        border: `1px solid ${palette.border}`,
        padding: '0.2rem 0.65rem',
        borderRadius: '9999px',
        fontSize: '0.75rem',
        fontWeight: '700',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        whiteSpace: 'nowrap',
      }}
    >
      <span>{safeLevel}</span>
      {score !== undefined && score !== null && <span>{score}</span>}
    </span>
  )
}
