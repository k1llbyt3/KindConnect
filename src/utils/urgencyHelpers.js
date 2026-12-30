import { URGENCY_COLORS } from './constants.js'
import { scoreToLevel } from './fallbackScore.js'

export const getUrgencyColor = (level) => {
  return URGENCY_COLORS[level] || URGENCY_COLORS.Pending
}

export const getUrgencyLevel = (score) => {
  return scoreToLevel(score)
}

export const toDateSafe = (timestamp) => {
  if (!timestamp) return null
  if (typeof timestamp.toDate === 'function') return timestamp.toDate()
  if (timestamp instanceof Date) return Number.isNaN(timestamp.getTime()) ? null : timestamp
  if (typeof timestamp === 'object' && typeof timestamp.seconds === 'number') {
    return new Date(timestamp.seconds * 1000)
  }
  const parsed = new Date(timestamp)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export const getRelativeTime = (timestamp) => {
  const date = toDateSafe(timestamp)
  if (!date) return 'Just now'
  const diff = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (diff < 60) return `${diff}s ago`
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

export const timeAgo = getRelativeTime
