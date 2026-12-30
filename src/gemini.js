import { getIdToken } from './firebase'
import {
  assessUrgencyDeterministic,
  matchVolunteersWeighted,
  assessWorkloadRisk,
  detectClusterCandidates,
  buildEvidenceBasedScenario,
  calculateResourceNeedsDeterministic,
  sanitizeUserText,
} from './utils/decisionEngine'

const AI_BASE_URL = (import.meta.env.VITE_AI_API_URL || '').replace(/\/$/, '')
const REQUEST_TIMEOUT_MS = 18_000

async function postAi(path, body) {
  const token = await getIdToken()
  if (!token) {
    const err = new Error('Authentication required for AI endpoint')
    err.code = 'UNAUTHENTICATED'
    throw err
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const res = await fetch(`${AI_BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
      body: JSON.stringify(body),
    })
    clearTimeout(timer)

    if (!res.ok) {
      const err = new Error(`AI proxy returned HTTP ${res.status}`)
      err.status = res.status
      throw err
    }
    return await res.json()
  } catch (err) {
    clearTimeout(timer)
    throw err
  }
}

// ─── URGENCY SCORING (HYBRID) ───────────────────────────────

export const scoreUrgency = async (report) => {
  const deterministic = assessUrgencyDeterministic(report)
  try {
    const result = await postAi('/api/ai/urgency', { report })
    if (result && typeof result.urgencyScore === 'number') {
      return result
    }
  } catch (err) {
    console.warn('AI urgency proxy unavailable, using deterministic fallback:', err.message)
  }
  return {
    ...deterministic,
    fallbackReason: 'AI backend unavailable; scored locally using deterministic baseline.',
  }
}

// ─── VOLUNTEER MATCHING (WEIGHTED + AI EXPLANATION) ─────────

export const matchVolunteers = async (report, volunteers, tasks = []) => {
  const localMatches = matchVolunteersWeighted(report, volunteers, tasks)
  if (localMatches.length === 0) return []
  try {
    const result = await postAi('/api/ai/match', { report, volunteers, tasks })
    if (result && Array.isArray(result.matches)) {
      const validIds = new Set(volunteers.filter((v) => v?.id).map((v) => String(v.id)))
      const verified = result.matches.filter((m) => validIds.has(String(m.volunteerId)))
      if (verified.length > 0) return verified
    }
  } catch (err) {
    console.warn('AI match proxy unavailable, using weighted local matching:', err.message)
  }
  return localMatches
}

export const simpleMatch = (report, volunteers, tasks = []) => {
  return matchVolunteersWeighted(report, volunteers, tasks)
}

// ─── EVIDENCE-GROUNDED IMPACT SCENARIO ──────────────────────

export async function predictImpact(report) {
  const baseline = buildEvidenceBasedScenario(report)
  try {
    const result = await postAi('/api/ai/impact-scenario', { report })
    if (result && result.predictedImpact && result.riskLevel) {
      return result
    }
  } catch (err) {
    console.warn('AI impact scenario unavailable, using baseline scenario:', err.message)
  }
  return baseline
}

// ─── DRAFT IMPACT STATEMENT GENERATOR ───────────────────────

export const generateImpactStatement = async (task) => {
  if (task.impactStatement) return task.impactStatement
  const fallback = `Draft: ${sanitizeUserText(task.issueType || 'community', 40)} task completed in ${sanitizeUserText(task.reportLocation || 'unspecified location', 100)}${task.completionNote ? ` (${sanitizeUserText(task.completionNote, 120)})` : ''}. Pending coordinator review.`

  try {
    const result = await postAi('/api/ai/impact-statement', { task })
    if (result?.impactStatement) return result.impactStatement
  } catch (err) {
    console.warn('AI impact statement unavailable, using draft fallback:', err.message)
  }
  return fallback
}

// ─── CRISIS CLUSTERING & DUPLICATE DETECTION ────────────────

export const detectReportCluster = async (newReport, existingReports) => {
  const heuristic = detectClusterCandidates(newReport, existingReports)
  if (!heuristic.clusterFound) return null

  try {
    const result = await postAi('/api/ai/cluster', { newReport, existingReports: existingReports.slice(0, 20) })
    if (result && result.clusterFound) {
      const validIds = new Set(existingReports.map((r) => String(r.id)))
      return {
        ...result,
        matchedReportIds: (result.matchedReportIds || []).filter((id) => validIds.has(String(id))),
      }
    }
  } catch (err) {
    console.warn('AI cluster summary unavailable, using heuristic candidates:', err.message)
  }
  return heuristic
}

// ─── WORKLOAD RISK INDICATOR (NON-DIAGNOSTIC) ───────────────

export const checkVolunteerWellbeing = async (volunteer, recentTasks, updateVolunteerFunc) => {
  const local = assessWorkloadRisk(volunteer, recentTasks)
  if (updateVolunteerFunc && volunteer?.id) {
    try {
      await updateVolunteerFunc(volunteer.id, {
        wellbeingStatus: local.wellbeingStatus,
        wellbeingReason: local.reason,
        wellbeingCheckedAt: new Date().toISOString(),
      })
    } catch (err) {
      console.warn('Skipping volunteer workload persistence:', err.message)
    }
  }
  return local
}

// ─── SMART VOLUNTEER TASK BRIEF ─────────────────────────────

export const generateTaskBrief = async (task, volunteer) => {
  if (task.taskBrief) return task.taskBrief
  const fallback = `Priority ${sanitizeUserText(task.urgencyLevel || 'Medium', 20)}: ${sanitizeUserText(task.issueType || 'community', 40)} task in ${sanitizeUserText(task.reportLocation || task.location || 'reported area', 100)}. Confirm arrival with coordinator and update status.`

  try {
    const result = await postAi('/api/ai/task-brief', { task, volunteer })
    if (result?.taskBrief) return result.taskBrief
  } catch (err) {
    console.warn('AI task brief unavailable, using fallback brief:', err.message)
  }
  return fallback
}

// ─── WEEKLY CRISIS INSIGHT SUMMARY ──────────────────────────

export const generateWeeklyInsight = async (stats) => {
  const fallback = {
    headline: `Summary from ${stats.totalReports || 0} report(s) and ${stats.completedTasks || 0} completed task(s).`,
    topCrisisType: stats.topCrisisType || 'N/A',
    hotspotArea: stats.hotspotArea || 'N/A',
    responseEfficiency: stats.avgResponseHours != null
      ? `Avg ${stats.avgResponseHours}h / Median ${stats.medianResponseHours ?? stats.avgResponseHours}h`
      : 'Insufficient completed tasks',
    keyInsight: 'All metrics calculated deterministically from authorized Firestore records.',
    recommendation: 'Prioritize unresolved critical incidents and open resource shortages.',
    isDraft: true,
    source: 'deterministic_fallback',
    generatedAt: new Date().toISOString(),
    dataPoints: {
      totalReports: stats.totalReports || 0,
      totalAffected: stats.totalReportedAffected || 0,
      completedTasks: stats.completedTasks || 0,
      avgResponseHrs: stats.avgResponseHours || 0,
    },
  }

  try {
    const result = await postAi('/api/ai/weekly-insight', { stats })
    if (result?.headline) {
      return {
        ...fallback,
        ...result,
        generatedAt: new Date().toISOString(),
      }
    }
  } catch (err) {
    console.warn('AI weekly insight unavailable, using calculated summary:', err.message)
  }
  return fallback
}

// ─── RESOURCE NEEDS CALCULATOR ──────────────────────────────

export const predictResourceNeeds = async (issueType, affectedCount) => {
  return calculateResourceNeedsDeterministic(issueType, affectedCount)
}

// ─── DRAFT MICRO-GRANT PROPOSAL ─────────────────────────────

export const generateGrantProposal = async (cluster) => {
  const affected = Math.max(1, Number(cluster.combinedAffectedCount) || 1)
  const fallback = {
    title: `DRAFT: ${cluster.issueType} Relief — ${cluster.location}`,
    executiveSummary: `Draft proposal supporting ${affected} reported affected individuals. All financial figures must be confirmed against supplier quotes prior to submission.`,
    estimatedCostUSD: null,
    costBreakdown: [],
    impactPromise: `Supports coordinated delivery of baseline emergency supplies in ${cluster.location}.`,
    isDraft: true,
    approvalStatus: 'draft_unapproved',
    source: 'deterministic_fallback',
  }

  try {
    const result = await postAi('/api/ai/grant-proposal', { cluster })
    if (result?.title) return result
  } catch (err) {
    console.warn('AI grant proposal unavailable, using draft fallback:', err.message)
  }
  return fallback
}
