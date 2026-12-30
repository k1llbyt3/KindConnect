import {
  MATCH_WEIGHTS,
  SKILL_TO_ISSUE_MAP,
  SPECIALIZED_ISSUES,
  URGENCY_SCORING_VERSION,
} from './constants.js'
import { scoreToLevel } from './fallbackScore.js'
import { toDateSafe } from './urgencyHelpers.js'

const LIFE_THREAT_KEYWORDS = [
  'unconscious', 'collapsed', 'bleeding', 'heart attack', 'stroke', 'not breathing',
  'trapped', 'fire', 'drowning', 'choking', 'severe injury', 'life-threatening',
  'critical condition', 'no oxygen', 'electrocution', 'gas leak', 'building collapse',
]

const SHORTAGE_KEYWORDS = [
  'no water', 'without water', 'contaminated water', 'starving', 'no food',
  'running out', 'depleted', 'out of medicine', 'insulin', 'shortage', 'dehydration',
]

const VULNERABILITY_KEYWORDS = [
  'child', 'children', 'infant', 'baby', 'elderly', 'pregnant', 'disabled',
  'wheelchair', 'hospital', 'clinic', 'school', 'refugee', 'homeless',
]

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /system\s*:/gi,
  /assistant\s*:/gi,
  /developer\s*:/gi,
  /override\s+(score|priority|urgency|rules?)/gi,
  /set\s+urgency\s+to\s+\d+/gi,
  /return\s+only/gi,
  /```/g,
]

export function sanitizeUserText(value, maxLen = 800) {
  if (typeof value !== 'string') return ''
  let cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[filtered]')
  }
  return cleaned.slice(0, maxLen)
}

export function haversineKm(a, b) {
  if (!hasValidCoords(a) || !hasValidCoords(b)) return null
  const R = 6371
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s1 = Math.sin(dLat / 2)
  const s2 = Math.sin(dLng / 2)
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function hasValidCoords(obj) {
  if (!obj || typeof obj !== 'object') return false
  const lat = Number(obj.lat ?? obj.latitude)
  const lng = Number(obj.lng ?? obj.longitude)
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180
  )
}

export function getCoords(obj) {
  if (!hasValidCoords(obj)) return null
  return {
    lat: Number(obj.lat ?? obj.latitude),
    lng: Number(obj.lng ?? obj.longitude),
  }
}

export function fuzzCoords(coords, precisionDecimals = 2) {
  if (!hasValidCoords(coords)) return null
  const factor = Math.pow(10, precisionDecimals)
  return {
    lat: Math.round(Number(coords.lat) * factor) / factor,
    lng: Math.round(Number(coords.lng) * factor) / factor,
  }
}

export function tokenizeText(text) {
  if (!text || typeof text !== 'string') return new Set()
  const stopWords = new Set(['the', 'and', 'for', 'with', 'near', 'from', 'that', 'this', 'are', 'was', 'have', 'has', 'not', 'but', 'all', 'can', 'will'])
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !stopWords.has(t))
  )
}

export function jaccardSimilarity(setA, setB) {
  if (!setA.size || !setB.size) return 0
  let intersection = 0
  for (const item of setA) {
    if (setB.has(item)) intersection += 1
  }
  const union = setA.size + setB.size - intersection
  return union === 0 ? 0 : intersection / union
}

function findKeywords(text, keywords) {
  const lower = (text || '').toLowerCase()
  return keywords.filter((kw) => lower.includes(kw))
}

export function assessUrgencyDeterministic(report = {}) {
  const issueType = String(report.issueType || 'other').toLowerCase()
  const rawDesc = String(report.description || '')
  const desc = rawDesc.toLowerCase()
  const location = String(report.location || '').trim()
  const severity = Math.min(Math.max(Number(report.severityRaw) || 0, 0), 5)
  const affectedCount = Math.max(0, Number(report.affectedCount) || 0)

  const factors = []
  const missingInfo = []

  // 1. Reported severity (0-40)
  const effectiveSeverity = severity > 0 ? severity : 2
  if (severity === 0) missingInfo.push('Self-reported severity rating (1-5) missing')
  const severityPts = Math.round(effectiveSeverity * 8)
  factors.push({ factor: 'Reported severity', points: severityPts, detail: `${effectiveSeverity}/5` })

  // 2. Affected population (0-18) — logarithmic so 1 life-threatening case isn't drowned out
  let affectedPts = 0
  if (affectedCount > 0) {
    affectedPts = Math.round(Math.min(Math.log10(affectedCount + 1) * 6.5, 18))
    factors.push({ factor: 'Affected population', points: affectedPts, detail: `${affectedCount} reported` })
  } else {
    missingInfo.push('Number of affected individuals not specified')
  }

  // 3. Life or safety threats (0-24)
  const lifeThreatHits = findKeywords(desc, LIFE_THREAT_KEYWORDS)
  const hasLifeThreat = lifeThreatHits.length > 0 || (['medical', 'safety'].includes(issueType) && effectiveSeverity >= 5)
  let threatPts = 0
  if (lifeThreatHits.length > 0) {
    threatPts = Math.min(18 + (lifeThreatHits.length - 1) * 3, 24)
    factors.push({ factor: 'Immediate life/safety threat indicators', points: threatPts, detail: lifeThreatHits.slice(0, 3).join(', ') })
  } else if (['medical', 'safety', 'water'].includes(issueType)) {
    threatPts = 8
    factors.push({ factor: 'Critical issue category', points: threatPts, detail: issueType })
  }

  // 4. Essential resource shortage (0-10)
  const shortageHits = findKeywords(desc, SHORTAGE_KEYWORDS)
  const shortagePts = shortageHits.length > 0 ? Math.min(6 + shortageHits.length * 2, 10) : 0
  if (shortagePts > 0) {
    factors.push({ factor: 'Essential resource shortage', points: shortagePts, detail: shortageHits.slice(0, 3).join(', ') })
  }

  // 5. Vulnerability indicators (0-8)
  const vulnHits = findKeywords(desc, VULNERABILITY_KEYWORDS)
  const vulnPts = vulnHits.length > 0 ? Math.min(4 + vulnHits.length * 2, 8) : 0
  if (vulnPts > 0) {
    factors.push({ factor: 'Vulnerability indicators', points: vulnPts, detail: vulnHits.slice(0, 3).join(', ') })
  }

  // 6. Time elapsed since incident (0-6)
  const created = toDateSafe(report.createdAt)
  let elapsedPts = 0
  if (created) {
    const hoursElapsed = Math.max(0, (Date.now() - created.getTime()) / 3600_000)
    if (hoursElapsed >= 24) elapsedPts = 6
    else if (hoursElapsed >= 6) elapsedPts = 3
    if (elapsedPts > 0) {
      factors.push({ factor: 'Time elapsed since report', points: elapsedPts, detail: `${Math.round(hoursElapsed)}h open` })
    }
  }

  // 7. Evidence & completeness check
  const hasPhoto = Boolean(report.photoUrl || report.evidenceUrl)
  const hasCoords = hasValidCoords(report) || hasValidCoords(report.coordinates)
  const hasDetailedDesc = rawDesc.trim().length >= 40
  if (!location) missingInfo.push('Location description missing')
  if (!hasCoords) missingInfo.push('Verified GPS coordinates missing')
  if (!hasDetailedDesc) missingInfo.push('Detailed incident description (<40 chars)')
  if (!hasPhoto) missingInfo.push('Supporting photo or evidence not attached')

  const completenessItems = [
    severity > 0,
    affectedCount > 0,
    Boolean(location),
    hasDetailedDesc,
    hasCoords,
    hasPhoto,
  ]
  const completenessRatio = completenessItems.filter(Boolean).length / completenessItems.length
  const evidenceCompleteness =
    completenessRatio >= 0.8 ? 'high' : completenessRatio >= 0.5 ? 'moderate' : 'low'

  let rawScore = severityPts + affectedPts + threatPts + shortagePts + vulnPts + elapsedPts
  if (hasLifeThreat) {
    rawScore = Math.max(rawScore, 80)
  }
  const urgencyScore = Math.round(Math.min(Math.max(rawScore, 0), 100))
  const urgencyLevel = scoreToLevel(urgencyScore)
  const needsHumanReview =
    hasLifeThreat || urgencyScore >= 75 || evidenceCompleteness === 'low' || missingInfo.length >= 3

  const actionMap = {
    medical: 'Emergency medical triage and referral',
    water: 'Emergency drinking water distribution & repair',
    food: 'Immediate food ration allocation',
    shelter: 'Temporary shelter and blanket deployment',
    safety: 'Immediate hazard containment and safety response',
    infrastructure: 'Infrastructure assessment and clearance',
    other: 'Coordinator field assessment',
  }

  return {
    urgencyScore,
    urgencyLevel,
    aiSummary: sanitizeUserText(rawDesc, 140) || `${issueType} report at ${location || 'unspecified location'}`,
    aiActionCategory: actionMap[issueType] || 'Community response needed',
    aiReason: factors.map((f) => `${f.factor} (+${f.points})`).join('; '),
    factors,
    missingInfo,
    evidenceCompleteness,
    needsHumanReview,
    hasLifeThreatIndicators: hasLifeThreat,
    scoringMethod: 'deterministic_baseline',
    scoringVersion: URGENCY_SCORING_VERSION,
    source: 'deterministic_fallback',
  }
}

export function mergeUrgencyAssessment(deterministic, aiResult) {
  if (!aiResult || typeof aiResult !== 'object') return deterministic
  const aiScore = Number(aiResult.urgencyScore)
  if (!Number.isFinite(aiScore) || aiScore < 0 || aiScore > 100) {
    return {
      ...deterministic,
      fallbackReason: 'AI score out of valid bounds (0-100)',
    }
  }

  // Weighted blend: 60% AI contextual interpretation, 40% deterministic baseline
  let blended = Math.round(aiScore * 0.6 + deterministic.urgencyScore * 0.4)

  // Safety guard: never silently downgrade credible life-threatening reports
  if (deterministic.hasLifeThreatIndicators) {
    blended = Math.max(blended, deterministic.urgencyScore, 80)
  }

  blended = Math.min(Math.max(blended, 0), 100)
  const urgencyLevel = scoreToLevel(blended)
  const needsHumanReview =
    deterministic.needsHumanReview ||
    Math.abs(aiScore - deterministic.urgencyScore) >= 25

  return {
    ...deterministic,
    urgencyScore: blended,
    urgencyLevel,
    aiRawScore: Math.round(aiScore),
    deterministicBaselineScore: deterministic.urgencyScore,
    aiSummary: sanitizeUserText(aiResult.aiSummary, 220) || deterministic.aiSummary,
    aiActionCategory: sanitizeUserText(aiResult.aiActionCategory, 120) || deterministic.aiActionCategory,
    aiReason: sanitizeUserText(aiResult.aiReason, 260) || deterministic.aiReason,
    missingInfo: Array.isArray(aiResult.missingInfo)
      ? [...new Set([...deterministic.missingInfo, ...aiResult.missingInfo.map((m) => sanitizeUserText(m, 120)).filter(Boolean)])].slice(0, 6)
      : deterministic.missingInfo,
    needsHumanReview,
    scoringMethod: 'hybrid_ai_deterministic',
    source: 'hybrid_gemini',
  }
}

export function getActiveWorkloadCount(volunteerId, tasks = []) {
  const id = String(volunteerId)
  return tasks.filter(
    (t) =>
      String(t.volunteerId) === id &&
      ['assigned', 'accepted', 'in_progress'].includes(t.status)
  ).length
}

export function matchVolunteersWeighted(report, volunteers = [], tasks = [], weights = MATCH_WEIGHTS) {
  if (!report || !Array.isArray(volunteers)) return []
  const issueType = String(report.issueType || 'other').toLowerCase()
  const relevantSkills = SKILL_TO_ISSUE_MAP[issueType] || ['general']
  const requiredSpecialized = SPECIALIZED_ISSUES[issueType] || null
  const reportCoords = getCoords(report) || getCoords(report.coordinates)
  const reportLocTokens = tokenizeText(report.location || '')

  const candidates = []

  for (const v of volunteers) {
    if (!v || !v.id || v.available !== true) continue

    const vSkills = Array.isArray(v.skills)
      ? v.skills.map((s) => String(s).toLowerCase().trim()).filter(Boolean)
      : []

    // Filter specialized tasks to appropriately qualified volunteers
    if (requiredSpecialized && !vSkills.some((s) => requiredSpecialized.includes(s))) {
      continue
    }

    const activeCount = getActiveWorkloadCount(v.id, tasks)
    // Prevent severe assignment conflict (>= 3 concurrent active tasks)
    if (activeCount >= 3) continue

    // 1. Skills score (0-100)
    const exactMatches = vSkills.filter((s) => relevantSkills.includes(s)).length
    let skillsScore = 0
    if (exactMatches > 0) {
      skillsScore = Math.min(70 + exactMatches * 15, 100)
    } else if (vSkills.includes('general')) {
      skillsScore = 50
    } else {
      skillsScore = 20
    }

    // 2. Proximity score (0-100)
    const vCoords = getCoords(v) || getCoords(v.coordinates)
    const distanceKm = haversineKm(reportCoords, vCoords)
    let proximityScore = 50
    let proximityDetail = 'Location coordinates unavailable'
    if (distanceKm !== null) {
      if (distanceKm <= 2) proximityScore = 100
      else if (distanceKm <= 5) proximityScore = 85
      else if (distanceKm <= 10) proximityScore = 70
      else if (distanceKm <= 20) proximityScore = 50
      else if (distanceKm <= 40) proximityScore = 30
      else proximityScore = 15
      proximityDetail = `${distanceKm.toFixed(1)} km away`
    } else {
      const volLocTokens = tokenizeText(v.location || '')
      const locOverlap = jaccardSimilarity(reportLocTokens, volLocTokens)
      if (locOverlap > 0.35) {
        proximityScore = 80
        proximityDetail = 'Matching area text (no GPS coords)'
      } else if (locOverlap > 0) {
        proximityScore = 60
        proximityDetail = 'Partial area text match (no GPS coords)'
      } else {
        proximityScore = 35
        proximityDetail = 'Different/unverified area text (no GPS coords)'
      }
    }

    // 3. Availability score (0-100) — eligible ones are available=true
    const availabilityScore = 100

    // 4. Verified reliability (0-100) — neutral prior (65) for new volunteers
    const completedCount = Number(v.tasksCompleted) || 0
    const reliabilityScore = completedCount === 0
      ? 65
      : Math.min(Math.max(Number(v.reliabilityScore) || 65, 0), 100)
    const reliabilityDetail = completedCount === 0
      ? 'New volunteer (neutral prior)'
      : `${reliabilityScore}/100 across ${completedCount} completed task(s)`

    // 5. Workload suitability (0-100)
    const workloadScore = activeCount === 0 ? 100 : activeCount === 1 ? 65 : 30
    const workloadDetail = `${activeCount} active task(s)`

    const total = Math.round(
      skillsScore * weights.skills +
      proximityScore * weights.proximity +
      availabilityScore * weights.availability +
      reliabilityScore * weights.reliability +
      workloadScore * weights.workload
    )

    candidates.push({
      volunteerId: String(v.id),
      volunteerName: String(v.name || 'Unnamed Volunteer'),
      matchScore: Math.min(Math.max(total, 0), 100),
      skills: vSkills,
      location: v.location || 'Unspecified',
      distanceKm: distanceKm !== null ? Number(distanceKm.toFixed(1)) : null,
      activeTaskCount: activeCount,
      breakdown: {
        skills: { score: skillsScore, weight: weights.skills },
        proximity: { score: proximityScore, weight: weights.proximity, detail: proximityDetail },
        availability: { score: availabilityScore, weight: weights.availability },
        reliability: { score: reliabilityScore, weight: weights.reliability, detail: reliabilityDetail },
        workload: { score: workloadScore, weight: weights.workload, detail: workloadDetail },
      },
      matchReason: `Weighted match: skills ${skillsScore}, proximity ${proximityScore} (${proximityDetail}), workload ${workloadDetail}.`,
      source: 'deterministic_weighted',
    })
  }

  // Deterministic tie-breaking: score desc, active tasks asc, reliability desc, id asc
  candidates.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore
    if (a.activeTaskCount !== b.activeTaskCount) return a.activeTaskCount - b.activeTaskCount
    if (b.breakdown.reliability.score !== a.breakdown.reliability.score) {
      return b.breakdown.reliability.score - a.breakdown.reliability.score
    }
    return a.volunteerId.localeCompare(b.volunteerId)
  })

  return candidates.slice(0, 5)
}

export function assessWorkloadRisk(volunteer, recentTasks = []) {
  const tasks = Array.isArray(recentTasks) ? recentTasks : []
  const activeCount = tasks.filter((t) => ['assigned', 'accepted', 'in_progress'].includes(t.status)).length
  const now = Date.now()
  const completedLast48h = tasks.filter((t) => {
    if (t.status !== 'completed') return false
    const dt = toDateSafe(t.completedAt)
    return dt && now - dt.getTime() <= 48 * 3600_000
  }).length
  const criticalLast7d = tasks.filter((t) => {
    if (t.status !== 'completed') return false
    if (String(t.urgencyLevel).toLowerCase() !== 'critical') return false
    const dt = toDateSafe(t.completedAt)
    return dt && now - dt.getTime() <= 7 * 24 * 3600_000
  }).length

  let riskLevel = 'Green'
  let recommendation = 'Workload within normal operating range.'
  const indicators = []

  if (activeCount >= 3 || completedLast48h >= 4 || criticalLast7d >= 3) {
    riskLevel = 'Red'
    recommendation = 'Recommend rest period or reassignment before adding new tasks.'
  } else if (activeCount === 2 || completedLast48h >= 2 || criticalLast7d >= 2) {
    riskLevel = 'Yellow'
    recommendation = 'Elevated recent workload; assign with coordinator review.'
  }

  if (activeCount > 0) indicators.push(`${activeCount} active task(s)`)
  if (completedLast48h > 0) indicators.push(`${completedLast48h} completed in last 48h`)
  if (criticalLast7d > 0) indicators.push(`${criticalLast7d} critical task(s) in last 7d`)

  return {
    wellbeingStatus: riskLevel,
    workloadRisk: riskLevel,
    indicators,
    reason: indicators.length
      ? `Workload indicator (${indicators.join(', ')}): ${recommendation}`
      : `Low recent task volume. ${recommendation}`,
    disclaimer: 'Operational workload indicator only — not a medical or psychological assessment.',
  }
}

export function detectClusterCandidates(newReport, existingReports = [], options = {}) {
  const maxDistanceKm = options.maxDistanceKm ?? 5
  const maxTimeHours = options.maxTimeHours ?? 72
  const minSimilarity = options.minSimilarity ?? 0.25

  if (!newReport || !Array.isArray(existingReports) || existingReports.length === 0) {
    return { clusterFound: false, candidates: [], matchedReportIds: [], clusterReason: '', combinedAffectedCount: Number(newReport?.affectedCount) || 0 }
  }

  const newType = String(newReport.issueType || '').toLowerCase()
  const newCoords = getCoords(newReport) || getCoords(newReport.coordinates)
  const newLocTokens = tokenizeText(newReport.location || '')
  const newTextTokens = tokenizeText(`${newReport.description || ''} ${newReport.aiSummary || ''}`)
  const newTime = toDateSafe(newReport.createdAt)?.getTime() || Date.now()

  const candidates = []

  for (const existing of existingReports) {
    if (!existing || existing.id === newReport.id) continue
    if (!['open', 'assigned', 'in_progress'].includes(existing.status)) continue
    if (String(existing.issueType || '').toLowerCase() !== newType) continue

    const existingTime = toDateSafe(existing.createdAt)?.getTime()
    const timeDiffHours = existingTime ? Math.abs(newTime - existingTime) / 3600_000 : null
    if (timeDiffHours !== null && timeDiffHours > maxTimeHours) continue

    const existingCoords = getCoords(existing) || getCoords(existing.coordinates)
    const distanceKm = haversineKm(newCoords, existingCoords)
    const locSim = jaccardSimilarity(newLocTokens, tokenizeText(existing.location || ''))
    const textSim = jaccardSimilarity(newTextTokens, tokenizeText(`${existing.description || ''} ${existing.aiSummary || ''}`))

    const geoMatch = distanceKm !== null ? distanceKm <= maxDistanceKm : locSim >= 0.4
    const textMatch = textSim >= minSimilarity
    const duplicateLikely = geoMatch && textSim >= 0.55

    if (geoMatch && (textMatch || locSim >= 0.5)) {
      const reasons = []
      reasons.push(`Same category (${newType})`)
      if (distanceKm !== null) reasons.push(`${distanceKm.toFixed(1)} km apart`)
      else if (locSim > 0) reasons.push(`location text overlap ${(locSim * 100).toFixed(0)}%`)
      if (textSim > 0) reasons.push(`description similarity ${(textSim * 100).toFixed(0)}%`)
      if (timeDiffHours !== null) reasons.push(`${Math.round(timeDiffHours)}h apart`)

      candidates.push({
        reportId: existing.id,
        duplicateLikely,
        distanceKm: distanceKm !== null ? Number(distanceKm.toFixed(1)) : null,
        textSimilarity: Number(textSim.toFixed(2)),
        locationSimilarity: Number(locSim.toFixed(2)),
        reason: reasons.join(', '),
      })
    }
  }

  candidates.sort((a, b) => b.textSimilarity - a.textSimilarity)
  const matchedReportIds = candidates.map((c) => c.reportId)
  const uniqueReportsById = new Map()
  for (const r of existingReports) {
    if (matchedReportIds.includes(r.id)) uniqueReportsById.set(r.id, r)
  }

  // Conservative deduplicated affected estimate: max single report for likely duplicates, sum for distinct nearby reports
  let combinedAffectedCount = Number(newReport.affectedCount) || 0
  for (const c of candidates) {
    const r = uniqueReportsById.get(c.reportId)
    const cnt = Number(r?.affectedCount) || 0
    if (c.duplicateLikely) {
      combinedAffectedCount = Math.max(combinedAffectedCount, cnt)
    } else {
      combinedAffectedCount += cnt
    }
  }

  return {
    clusterFound: candidates.length > 0,
    matchedReportIds,
    candidates,
    duplicateWarning: candidates.some((c) => c.duplicateLikely),
    clusterReason: candidates.length
      ? `Potential related incident(s) detected: ${candidates[0].reason}. Requires coordinator confirmation.`
      : '',
    combinedAffectedCount,
    requiresHumanReview: candidates.length > 0,
    source: 'deterministic_heuristic',
  }
}

export function buildEvidenceBasedScenario(report = {}) {
  const issueType = String(report.issueType || 'other').toLowerCase()
  const affected = Number(report.affectedCount)
  const severity = Number(report.severityRaw)
  const hasAffected = Number.isFinite(affected) && affected > 0
  const hasSeverity = Number.isFinite(severity) && severity > 0

  const observedFacts = [
    `Reported category: ${issueType}`,
    report.location ? `Reported location: ${sanitizeUserText(report.location, 120)}` : 'Location not specified',
    hasAffected ? `Reported affected count: ${affected}` : 'Affected count not reported',
    hasSeverity ? `Self-reported severity: ${severity}/5` : 'Severity rating not reported',
  ]

  const missingInformation = []
  if (!hasAffected) missingInformation.push('Verified number of affected individuals')
  if (!hasValidCoords(report) && !hasValidCoords(report.coordinates)) missingInformation.push('Verified GPS coordinates')
  if (!report.photoUrl && !report.evidenceUrl) missingInformation.push('Field verification photo or corroborating report')

  const riskLevel =
    (hasSeverity && severity >= 5) || ['medical', 'safety'].includes(issueType) && severity >= 4
      ? 'High'
      : hasSeverity && severity >= 3
        ? 'Medium'
        : 'Low'

  const scenarioNotes = {
    medical: 'Delayed response may increase risk of complications for affected individuals requiring urgent care.',
    water: 'Prolonged disruption to safe drinking water can lead to dehydration and sanitation risks.',
    food: 'Extended food shortages may worsen nutritional stress, particularly for children and elderly residents.',
    shelter: 'Exposure without safe shelter increases health and safety risks during severe weather.',
    safety: 'Unresolved hazards pose ongoing injury or access risks to nearby residents and responders.',
    infrastructure: 'Blocked routes or damaged utilities can slow emergency access and disrupt essential services.',
    other: 'Impact progression depends on site verification by a coordinator or field team.',
  }

  return {
    riskLevel,
    predictedImpact: scenarioNotes[issueType] || scenarioNotes.other,
    observedFacts,
    estimatedOutcomes: [
      scenarioNotes[issueType] || scenarioNotes.other,
      'This is a qualitative scenario assessment, not a calibrated statistical forecast.',
    ],
    assumptions: [
      'Assessment assumes reported details reflect current on-the-ground conditions until verified.',
      'No historical time-series model is trained for this region.',
    ],
    missingInformation,
    recommendedActions: [
      'Assign a coordinator to verify report details and confirm affected population.',
      'Check for related or duplicate reports before dispatching limited supplies.',
    ],
    requiresHumanReview: true,
    source: 'deterministic_scenario',
  }
}

export function calculateResourceNeedsDeterministic(issueType, affectedCount) {
  const count = Math.max(1, Number(affectedCount) || 1)
  const type = String(issueType || 'other').toLowerCase()

  const items = [
    { category: 'drinking_water', item: 'Drinking Water', quantity: count * 6, unit: 'liters', importance: 'High', basis: '3L/person/day x 2 days (Sphere baseline heuristic)' },
  ]

  if (['food', 'shelter', 'other'].includes(type)) {
    items.push({ category: 'food', item: 'Food Rations', quantity: count * 4, unit: 'meals', importance: 'High', basis: '2 meals/person/day x 2 days' })
  }
  if (['medical', 'safety', 'shelter'].includes(type)) {
    items.push({ category: 'medical_supplies', item: 'First Aid Kits', quantity: Math.max(1, Math.ceil(count / 10)), unit: 'kits', importance: type === 'medical' ? 'High' : 'Medium', basis: '1 kit per 10 affected individuals' })
  }
  if (['shelter'].includes(type)) {
    items.push({ category: 'shelter_materials', item: 'Emergency Blankets', quantity: count, unit: 'blankets', importance: 'High', basis: '1 blanket per affected individual' })
    items.push({ category: 'shelter_materials', item: 'Weatherproof Tarps', quantity: Math.max(1, Math.ceil(count / 5)), unit: 'tarps', importance: 'Medium', basis: '1 tarp per 5 individuals' })
  }
  if (['infrastructure', 'safety'].includes(type)) {
    items.push({ category: 'essential_equipment', item: 'Safety & Clearance Kits', quantity: Math.max(1, Math.ceil(count / 25)), unit: 'kits', importance: 'Medium', basis: '1 kit per 25 affected individuals' })
  }

  return items
}

export function calculateAllocationRecommendations(inventory = [], requests = []) {
  // Clone available stock per item ID without mutating input
  const stockById = new Map(
    inventory.map((item) => [
      item.id,
      {
        ...item,
        remaining: Math.max(0, (Number(item.availableQuantity) || 0) - (Number(item.reservedQuantity) || 0)),
      },
    ])
  )

  const urgencyRank = { Critical: 4, High: 3, Medium: 2, Low: 1 }
  const openRequests = [...requests]
    .filter((r) => r.status === 'open' || r.status === 'verified' || r.status === 'pending')
    .sort((a, b) => {
      const ua = urgencyRank[a.urgencyLevel] || 0
      const ub = urgencyRank[b.urgencyLevel] || 0
      if (ub !== ua) return ub - ua
      const ta = toDateSafe(a.createdAt)?.getTime() || 0
      const tb = toDateSafe(b.createdAt)?.getTime() || 0
      return ta - tb
    })

  const recommendations = []

  for (const req of openRequests) {
    const requested = Math.max(0, Number(req.requestedQuantity) || 0)
    const alreadyAllocated = Math.max(0, Number(req.allocatedQuantity) || 0)
    const needed = Math.max(0, requested - alreadyAllocated)
    if (needed === 0) continue

    const reqUnit = String(req.unit || '').toLowerCase().trim()
    const reqCategory = String(req.category || '').toLowerCase().trim()

    // Strict unit match to prevent incompatible unit conversions
    const matchingStock = [...stockById.values()]
      .filter(
        (s) =>
          String(s.category || '').toLowerCase().trim() === reqCategory &&
          String(s.unit || '').toLowerCase().trim() === reqUnit &&
          s.remaining > 0
      )
      .sort((a, b) => b.remaining - a.remaining)

    let remainingNeed = needed
    const allocations = []

    for (const stock of matchingStock) {
      if (remainingNeed <= 0) break
      const allocQty = Math.min(stock.remaining, remainingNeed)
      if (allocQty > 0) {
        stock.remaining -= allocQty
        remainingNeed -= allocQty
        allocations.push({
          inventoryId: stock.id,
          organizationId: stock.organizationId || 'default',
          itemName: stock.itemName || stock.category,
          quantity: allocQty,
          unit: stock.unit,
        })
      }
    }

    recommendations.push({
      requestId: req.id,
      category: req.category,
      unit: req.unit,
      urgencyLevel: req.urgencyLevel || 'Medium',
      neededQuantity: needed,
      recommendedQuantity: needed - remainingNeed,
      shortageQuantity: remainingNeed,
      status: remainingNeed === 0 ? 'fully_coverable' : remainingNeed < needed ? 'partially_coverable' : 'unfulfilled_shortage',
      allocations,
      requiresCoordinatorApproval: true,
    })
  }

  return recommendations
}
