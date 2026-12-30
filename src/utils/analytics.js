import { toDateSafe } from './urgencyHelpers.js'

export function calculateMedian(numbers) {
  const valid = numbers.filter((n) => typeof n === 'number' && Number.isFinite(n)).sort((a, b) => a - b)
  if (valid.length === 0) return null
  const mid = Math.floor(valid.length / 2)
  return valid.length % 2 === 0 ? Number(((valid[mid - 1] + valid[mid]) / 2).toFixed(2)) : Number(valid[mid].toFixed(2))
}

export function computeImpactAnalytics({
  reports = [],
  tasks = [],
  volunteers = [],
  inventory = [],
  requests = [],
  startDate = null,
  endDate = null,
  organizationId = 'All',
} = {}) {
  const startMs = startDate ? new Date(startDate).getTime() : null
  const endMs = endDate ? new Date(endDate).getTime() + 86399_999 : null

  const inDateRange = (ts) => {
    if (!startMs && !endMs) return true
    const dt = toDateSafe(ts)
    if (!dt) return false
    const ms = dt.getTime()
    if (startMs && ms < startMs) return false
    if (endMs && ms > endMs) return false
    return true
  }

  const inOrg = (orgId) => organizationId === 'All' || !orgId || orgId === organizationId

  const filteredReports = reports.filter((r) => inDateRange(r.createdAt) && inOrg(r.organizationId))
  const filteredTasks = tasks.filter((t) => inDateRange(t.createdAt) && inOrg(t.organizationId))
  const filteredRequests = requests.filter((r) => inDateRange(r.createdAt) && inOrg(r.organizationId))
  const filteredInventory = inventory.filter((i) => inOrg(i.organizationId))

  const totalReports = filteredReports.length
  const verifiedReports = filteredReports.filter((r) => r.verified === true || r.status === 'completed' || r.status === 'resolved').length
  const resolvedReports = filteredReports.filter((r) => r.status === 'completed' || r.status === 'resolved').length
  const outstandingReports = filteredReports.filter((r) => !['completed', 'resolved'].includes(r.status)).length

  // Prevent double-counting beneficiaries across clustered reports
  const seenClusterIds = new Set()
  let verifiedBeneficiaries = 0
  let totalReportedAffected = 0

  for (const r of filteredReports) {
    if (r.clusterId) {
      if (seenClusterIds.has(r.clusterId)) continue
      seenClusterIds.add(r.clusterId)
      const count = Number(r.combinedAffectedCount ?? r.affectedCount) || 0
      totalReportedAffected += count
      if (r.verified === true || r.status === 'completed' || r.status === 'resolved') {
        verifiedBeneficiaries += count
      }
    } else {
      const count = Number(r.affectedCount) || 0
      totalReportedAffected += count
      if (r.verified === true || r.status === 'completed' || r.status === 'resolved') {
        verifiedBeneficiaries += count
      }
    }
  }

  const completedTasks = filteredTasks.filter((t) => t.status === 'completed')
  const taskCompletionRate = filteredTasks.length > 0
    ? Number(((completedTasks.length / filteredTasks.length) * 100).toFixed(1))
    : null

  const responseHoursList = completedTasks
    .map((t) => {
      if (typeof t.hoursToComplete === 'number' && Number.isFinite(t.hoursToComplete) && t.hoursToComplete >= 0) {
        return t.hoursToComplete
      }
      const created = toDateSafe(t.createdAt)
      const completed = toDateSafe(t.completedAt)
      if (!created || !completed) return null
      const diff = (completed.getTime() - created.getTime()) / 3600_000
      return diff >= 0 ? Number(diff.toFixed(2)) : null
    })
    .filter((n) => n !== null)

  const avgResponseHours = responseHoursList.length > 0
    ? Number((responseHoursList.reduce((a, b) => a + b, 0) / responseHoursList.length).toFixed(2))
    : null
  const medianResponseHours = calculateMedian(responseHoursList)

  // Category & urgency trends
  const byCategory = {}
  const byUrgency = {}
  const byDay = {}
  for (const r of filteredReports) {
    const cat = String(r.issueType || 'other').toLowerCase()
    byCategory[cat] = (byCategory[cat] || 0) + 1
    const urg = r.urgencyLevel || 'Pending'
    byUrgency[urg] = (byUrgency[urg] || 0) + 1
    const dt = toDateSafe(r.createdAt)
    if (dt) {
      const dayKey = dt.toISOString().slice(0, 10)
      byDay[dayKey] = (byDay[dayKey] || 0) + 1
    }
  }

  // Volunteer participation & workload
  const activeVolunteers = volunteers.filter((v) => v.available === true).length
  const totalVolunteers = volunteers.length
  const workloadByVolunteer = {}
  for (const t of filteredTasks) {
    const vid = String(t.volunteerId || '')
    if (!vid) continue
    if (!workloadByVolunteer[vid]) {
      workloadByVolunteer[vid] = { name: t.volunteerName || vid, active: 0, completed: 0 }
    }
    if (t.status === 'completed') workloadByVolunteer[vid].completed += 1
    else workloadByVolunteer[vid].active += 1
  }

  // Resource stats & shortages
  const resourceTotals = {}
  for (const item of filteredInventory) {
    const key = `${item.category}|${item.unit}`
    if (!resourceTotals[key]) {
      resourceTotals[key] = { category: item.category, unit: item.unit, available: 0, reserved: 0, distributed: 0, requested: 0, shortage: 0 }
    }
    resourceTotals[key].available += Math.max(0, Number(item.availableQuantity) || 0)
    resourceTotals[key].reserved += Math.max(0, Number(item.reservedQuantity) || 0)
    resourceTotals[key].distributed += Math.max(0, Number(item.distributedQuantity) || 0)
  }
  for (const req of filteredRequests) {
    if (req.status === 'rejected') continue
    const key = `${req.category}|${req.unit}`
    if (!resourceTotals[key]) {
      resourceTotals[key] = { category: req.category, unit: req.unit, available: 0, reserved: 0, distributed: 0, requested: 0, shortage: 0 }
    }
    const need = Math.max(0, (Number(req.requestedQuantity) || 0) - (Number(req.allocatedQuantity) || 0))
    resourceTotals[key].requested += Math.max(0, Number(req.requestedQuantity) || 0)
    resourceTotals[key].shortage += need
  }

  const resourceSummary = Object.values(resourceTotals).map((r) => ({
    ...r,
    unallocatedStock: Math.max(0, r.available - r.reserved),
    netShortage: Math.max(0, r.shortage - Math.max(0, r.available - r.reserved)),
  }))

  const totalNetShortages = resourceSummary.filter((r) => r.netShortage > 0).length

  return {
    totalReports,
    verifiedReports,
    resolvedReports,
    outstandingReports,
    totalReportedAffected,
    verifiedBeneficiaries,
    totalTasks: filteredTasks.length,
    completedTasks: completedTasks.length,
    taskCompletionRate,
    avgResponseHours,
    medianResponseHours,
    responseSampleSize: responseHoursList.length,
    totalVolunteers,
    activeVolunteers,
    volunteerWorkload: Object.values(workloadByVolunteer).sort((a, b) => (b.active + b.completed) - (a.active + a.completed)),
    byCategory,
    byUrgency,
    byDay: Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0])).map(([date, count]) => ({ date, count })),
    resourceSummary,
    totalNetShortages,
  }
}

export function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function reportsToCsv(reports = []) {
  const headers = [
    'id', 'createdAt', 'issueType', 'location', 'status',
    'urgencyLevel', 'urgencyScore', 'severityRaw', 'affectedCount',
    'clusterId', 'verified', 'scoringMethod',
  ]
  const rows = reports.map((r) => {
    const dt = toDateSafe(r.createdAt)
    return headers.map((h) => {
      if (h === 'createdAt') return escapeCsvCell(dt ? dt.toISOString() : '')
      return escapeCsvCell(r[h])
    }).join(',')
  })
  return [headers.join(','), ...rows].join('\r\n')
}
