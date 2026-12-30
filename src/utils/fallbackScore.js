export const URGENCY_SCORING_VERSION = '2.0.0'

export const scoreToLevel = (score) => {
  if (score === null || score === undefined || Number.isNaN(Number(score))) return 'Pending'
  const n = Math.min(Math.max(Number(score), 0), 100)
  if (n >= 80) return 'Critical'
  if (n >= 60) return 'High'
  if (n >= 40) return 'Medium'
  return 'Low'
}

export const fallbackUrgencyScore = (severityRaw, affectedCount, issueType) => {
  const s = Math.min(Math.max(Number(severityRaw) || 1, 1), 5)
  const a = Math.min(Math.max(Number(affectedCount) || 1, 1), 10000)

  const severityScore = s * 14
  const affectedScore = Math.min(Math.log10(a + 1) * 8, 20)
  const typeBonus = ['medical', 'water', 'safety'].includes(issueType) ? 10 : 0

  return Math.round(Math.min(severityScore + affectedScore + typeBonus, 100))
}
