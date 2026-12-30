import { describe, it, expect } from 'vitest'
import { computeImpactAnalytics, calculateMedian, reportsToCsv } from '../src/utils/analytics.js'

describe('Impact analytics', () => {
  it('calculates median cleanly', () => {
    expect(calculateMedian([1, 5, 3])).toBe(3)
    expect(calculateMedian([2, 4, 6, 8])).toBe(5)
    expect(calculateMedian([])).toBeNull()
  })

  it('deduplicates clustered beneficiaries and computes response metrics', () => {
    const reports = [
      { id: 'r1', issueType: 'water', status: 'completed', affectedCount: 40, clusterId: 'c1', combinedAffectedCount: 60, verified: true, createdAt: '2026-12-01T10:00:00Z' },
      { id: 'r2', issueType: 'water', status: 'completed', affectedCount: 20, clusterId: 'c1', combinedAffectedCount: 60, verified: true, createdAt: '2026-12-01T11:00:00Z' },
      { id: 'r3', issueType: 'food', status: 'open', affectedCount: 15, createdAt: '2026-12-02T10:00:00Z' },
    ]
    const tasks = [
      { id: 't1', volunteerId: 'v1', status: 'completed', hoursToComplete: 2, createdAt: '2026-12-01T10:00:00Z' },
      { id: 't2', volunteerId: 'v1', status: 'completed', hoursToComplete: 4, createdAt: '2026-12-01T12:00:00Z' },
      { id: 't3', volunteerId: 'v2', status: 'in_progress', createdAt: '2026-12-02T10:00:00Z' },
    ]
    const inventory = [{ category: 'drinking_water', unit: 'liters', availableQuantity: 20, reservedQuantity: 0, distributedQuantity: 10 }]
    const requests = [{ category: 'drinking_water', unit: 'liters', requestedQuantity: 50, allocatedQuantity: 0, status: 'open', createdAt: '2026-12-02T10:00:00Z' }]

    const stats = computeImpactAnalytics({ reports, tasks, volunteers: [{ available: true }, { available: false }], inventory, requests })
    expect(stats.totalReports).toBe(3)
    expect(stats.verifiedBeneficiaries).toBe(60) // deduplicated cluster
    expect(stats.outstandingReports).toBe(1)
    expect(stats.avgResponseHours).toBe(3)
    expect(stats.medianResponseHours).toBe(3)
    expect(stats.taskCompletionRate).toBe(66.7)
    expect(stats.totalNetShortages).toBe(1)
  })

  it('escapes CSV values containing commas and quotes', () => {
    const csv = reportsToCsv([{ id: 'r1', location: 'Ward 5, "North"', issueType: 'water', status: 'open' }])
    expect(csv).toContain('"Ward 5, ""North"""')
  })
})
