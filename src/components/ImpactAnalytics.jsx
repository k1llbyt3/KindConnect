import React, { useMemo, useState } from 'react'
import { computeImpactAnalytics, reportsToCsv } from '../utils/analytics'
import { generateWeeklyInsight } from '../gemini'
import LoadingSpinner from './LoadingSpinner'

export default function ImpactAnalytics({ reports = [], tasks = [], volunteers = [], inventory = [], requests = [] }) {
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [organizationId, setOrganizationId] = useState('All')
  const [narrative, setNarrative] = useState(null)
  const [generatingNarrative, setGeneratingNarrative] = useState(false)

  const orgOptions = useMemo(() => {
    const ids = new Set(['default'])
    for (const item of [...reports, ...tasks, ...inventory, ...requests]) {
      if (item.organizationId) ids.add(item.organizationId)
    }
    return ['All', ...Array.from(ids)]
  }, [reports, tasks, inventory, requests])

  const stats = useMemo(
    () =>
      computeImpactAnalytics({
        reports,
        tasks,
        volunteers,
        inventory,
        requests,
        startDate: startDate || null,
        endDate: endDate || null,
        organizationId,
      }),
    [reports, tasks, volunteers, inventory, requests, startDate, endDate, organizationId]
  )

  const handleExportCsv = () => {
    const csv = reportsToCsv(reports)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kindconnect-impact-reports-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleGenerateSummary = async () => {
    setGeneratingNarrative(true)
    try {
      const topCategory = Object.entries(stats.byCategory).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A'
      const result = await generateWeeklyInsight({ ...stats, topCrisisType: topCategory })
      setNarrative(result)
    } finally {
      setGeneratingNarrative(false)
    }
  }

  const categoryEntries = Object.entries(stats.byCategory).sort((a, b) => b[1] - a[1])
  const maxCategoryCount = Math.max(1, ...categoryEntries.map(([, c]) => c))

  return (
    <section aria-label="Impact analytics and accountability" className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--text-main)' }}>Impact Analytics &amp; Accountability</h2>
          <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.82rem', color: 'var(--text-dim)' }}>
            Calculated deterministically from authorized Firestore records. Clustered reports are deduplicated.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={handleGenerateSummary} disabled={generatingNarrative} className="btn-secondary" style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem' }}>
            {generatingNarrative ? <><LoadingSpinner />Summarizing...</> : 'Generate Narrative'}
          </button>
          <button type="button" onClick={handleExportCsv} className="btn-secondary" style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem' }}>
            Export CSV
          </button>
          <button type="button" onClick={() => window.print()} className="btn-secondary" style={{ fontSize: '0.8rem', padding: '0.4rem 0.75rem' }}>
            Print Report
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        <label style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
          From
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="form-input" style={{ marginTop: '0.2rem', padding: '0.35rem 0.5rem', fontSize: '0.82rem' }} />
        </label>
        <label style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
          To
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="form-input" style={{ marginTop: '0.2rem', padding: '0.35rem 0.5rem', fontSize: '0.82rem' }} />
        </label>
        <label style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
          Organization
          <select value={organizationId} onChange={(e) => setOrganizationId(e.target.value)} className="form-input" style={{ marginTop: '0.2rem', padding: '0.35rem 0.5rem', fontSize: '0.82rem' }}>
            {orgOptions.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
      </div>

      {/* KPI Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
        <MetricCard label="Reports Received" value={stats.totalReports} />
        <MetricCard label="Verified / Resolved" value={`${stats.verifiedReports} / ${stats.resolvedReports}`} />
        <MetricCard label="Outstanding" value={stats.outstandingReports} />
        <MetricCard label="Verified Beneficiaries" value={stats.verifiedBeneficiaries} note="Cluster-deduplicated" />
        <MetricCard label="Completion Rate" value={stats.taskCompletionRate !== null ? `${stats.taskCompletionRate}%` : 'Unavailable'} />
        <MetricCard
          label="Avg / Median Response"
          value={stats.avgResponseHours !== null ? `${stats.avgResponseHours}h / ${stats.medianResponseHours}h` : 'Unavailable'}
          note={stats.responseSampleSize ? `n=${stats.responseSampleSize} completed task(s)` : 'Needs completed tasks'}
        />
        <MetricCard label="Active Volunteers" value={`${stats.activeVolunteers} / ${stats.totalVolunteers}`} />
        <MetricCard label="Net Resource Shortages" value={stats.totalNetShortages} highlight={stats.totalNetShortages > 0} />
      </div>

      {/* Category Breakdown */}
      {categoryEntries.length > 0 && (
        <div style={{ marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '0.92rem', margin: '0 0 0.6rem 0', color: 'var(--text-main)' }}>Reports by Category</h3>
          <div style={{ display: 'grid', gap: '0.4rem' }}>
            {categoryEntries.map(([category, count]) => (
              <div key={category} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 40px', alignItems: 'center', gap: '0.6rem', fontSize: '0.82rem' }}>
                <span style={{ textTransform: 'capitalize', color: 'var(--text-main)' }}>{category}</span>
                <div style={{ height: '10px', background: 'var(--bg-dark)', borderRadius: '999px', overflow: 'hidden', border: '1px solid var(--border)' }}>
                  <div style={{ width: `${(count / maxCategoryCount) * 100}%`, height: '100%', background: 'var(--accent-primary)' }} />
                </div>
                <span style={{ textAlign: 'right', color: 'var(--text-dim)', fontWeight: 600 }}>{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {narrative && (
        <div style={{ background: 'var(--bg-dark)', border: '1px solid var(--border)', borderLeft: '3px solid var(--accent-primary)', borderRadius: '8px', padding: '0.9rem', fontSize: '0.88rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <strong style={{ color: 'var(--accent-primary)', fontSize: '0.78rem', textTransform: 'uppercase' }}>
              Draft Narrative Summary ({narrative.source})
            </strong>
          </div>
          <p style={{ margin: '0 0 0.4rem 0', color: 'var(--text-main)' }}>{narrative.headline}</p>
          <p style={{ margin: 0, color: 'var(--text-dim)', fontSize: '0.82rem' }}>
            <strong>Recommendation:</strong> {narrative.recommendation}
          </p>
        </div>
      )}
    </section>
  )
}

function MetricCard({ label, value, note, highlight = false }) {
  return (
    <div style={{ background: 'var(--bg-dark)', border: `1px solid ${highlight ? 'var(--critical)' : 'var(--border)'}`, borderRadius: '10px', padding: '0.75rem' }}>
      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
      <div style={{ fontSize: '1.25rem', fontWeight: 700, color: highlight ? 'var(--critical)' : 'var(--text-main)', marginTop: '0.2rem' }}>{value}</div>
      {note && <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)', marginTop: '0.15rem' }}>{note}</div>}
    </div>
  )
}
