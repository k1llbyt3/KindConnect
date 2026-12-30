import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { getCoords, fuzzCoords } from '../utils/decisionEngine'
import UrgencyBadge from './UrgencyBadge'

const URGENCY_MARKER_COLORS = {
  Critical: '#dc2626',
  High: '#ea580c',
  Medium: '#ca8a04',
  Low: '#16a34a',
  Pending: '#64748b',
}

export default function CrisisMap({
  reports = [],
  clusters = [],
  volunteers = [],
  showVolunteerAggregate = false,
  selectable = false,
  selectedCoords = null,
  onSelectCoords = null,
  height = 420,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markersLayerRef = useRef(null)
  const [viewMode, setViewMode] = useState('map')
  const [mapError, setMapError] = useState(null)

  const mappableReports = reports
    .map((r) => {
      const raw = getCoords(r) || getCoords(r.coordinates)
      if (!raw) return null
      // Protect precise location of vulnerable/safety/medical reports in shared views
      const shouldFuzz = !selectable && (r.protectLocation === true || r.issueType === 'safety' || r.issueType === 'medical')
      return { report: r, coords: shouldFuzz ? fuzzCoords(raw, 2) : raw, fuzzed: shouldFuzz }
    })
    .filter(Boolean)

  const unmappedCount = reports.length - mappableReports.length
  const availableVolunteersCount = volunteers.filter((v) => v.available === true).length
  const duplicateReportsCount = reports.filter((r) => r.duplicateWarning || r.clusterId).length

  useEffect(() => {
    if (viewMode !== 'map' || !containerRef.current) return
    if (mapRef.current) return

    try {
      const defaultCenter = selectedCoords
        ? [selectedCoords.lat, selectedCoords.lng]
        : mappableReports[0]
          ? [mappableReports[0].coords.lat, mappableReports[0].coords.lng]
          : [12.9716, 77.5946] // Bengaluru default region when no coords exist yet

      const map = L.map(containerRef.current, { scrollWheelZoom: false }).setView(defaultCenter, 11)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap contributors',
      }).on('tileerror', () => {
        setMapError('Map tiles failed to load. You can switch to the accessible list view below.')
      }).addTo(map)

      markersLayerRef.current = L.layerGroup().addTo(map)
      mapRef.current = map

      if (selectable && onSelectCoords) {
        map.on('click', (e) => {
          onSelectCoords({
            lat: Number(e.latlng.lat.toFixed(5)),
            lng: Number(e.latlng.lng.toFixed(5)),
          })
        })
      }
    } catch (err) {
      setMapError('Unable to initialize map view.')
      setViewMode('list')
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
        markersLayerRef.current = null
      }
    }
  }, [viewMode])

  useEffect(() => {
    const map = mapRef.current
    const layer = markersLayerRef.current
    if (!map || !layer) return
    layer.clearLayers()

    if (selectedCoords && selectable) {
      L.circleMarker([selectedCoords.lat, selectedCoords.lng], {
        radius: 9,
        fillColor: '#4f46e5',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.95,
      })
        .bindPopup(`Selected: ${selectedCoords.lat.toFixed(4)}, ${selectedCoords.lng.toFixed(4)}`)
        .addTo(layer)
      map.setView([selectedCoords.lat, selectedCoords.lng], Math.max(map.getZoom(), 12))
    }

    const bounds = []
    for (const item of mappableReports) {
      const { report, coords, fuzzed } = item
      const color = URGENCY_MARKER_COLORS[report.urgencyLevel] || URGENCY_MARKER_COLORS.Pending
      const radius = report.clusterId ? 13 : report.urgencyLevel === 'Critical' ? 11 : 8
      bounds.push([coords.lat, coords.lng])

      const popupDiv = document.createElement('div')
      popupDiv.style.minWidth = '190px'
      popupDiv.innerHTML = `
        <div style="font-weight:700;margin-bottom:4px;text-transform:capitalize;">${(report.issueType || 'Issue').replace(/</g, '&lt;')} — ${report.urgencyLevel || 'Pending'}</div>
        <div style="font-size:12px;margin-bottom:4px;">${(report.location || '').replace(/</g, '&lt;')}</div>
        <div style="font-size:12px;margin-bottom:6px;">Affected: ${Number(report.combinedAffectedCount ?? report.affectedCount) || 0}</div>
        ${fuzzed ? '<div style="font-size:11px;color:#b45309;margin-bottom:4px;">Approximate location shown for privacy.</div>' : ''}
        ${report.clusterId ? '<div style="font-size:11px;color:#4f46e5;margin-bottom:4px;">Part of crisis cluster</div>' : ''}
        <a href="/report/${encodeURIComponent(report.id)}" style="font-size:12px;font-weight:600;color:#4f46e5;">Open Report Details &rarr;</a>
      `

      L.circleMarker([coords.lat, coords.lng], {
        radius,
        fillColor: color,
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.88,
      })
        .bindPopup(popupDiv)
        .addTo(layer)
    }

    if (bounds.length > 0 && !selectable) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 })
    }
  }, [mappableReports.length, selectedCoords?.lat, selectedCoords?.lng, reports])

  return (
    <section aria-label="Crisis intelligence map" className="card" style={{ padding: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-main)' }}>
            {selectable ? 'Select Incident Location on Map (Optional)' : 'Crisis Intelligence Map'}
          </h3>
          <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-dim)' }}>
            {selectable
              ? 'Click on the map to capture approximate coordinates. Do not pinpoint vulnerable individuals.'
              : `${mappableReports.length} mapped · ${unmappedCount} without coordinates · ${clusters.length} active cluster(s)`}
            {!selectable && duplicateReportsCount > 0 ? ` · ${duplicateReportsCount} clustered/potential duplicate(s)` : ''}
            {!selectable && showVolunteerAggregate ? ` · ${availableVolunteersCount} available volunteer(s) (aggregate)` : ''}
          </p>
        </div>

        {!selectable && (
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={viewMode === 'map' ? 'btn-primary' : 'btn-secondary'}
              style={{ padding: '0.35rem 0.7rem', fontSize: '0.8rem' }}
            >
              Map View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}
              style={{ padding: '0.35rem 0.7rem', fontSize: '0.8rem' }}
            >
              List View
            </button>
          </div>
        )}
      </div>

      {mapError && (
        <div role="status" style={{ background: 'var(--high-bg)', color: 'var(--high)', padding: '0.5rem 0.75rem', borderRadius: '6px', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
          {mapError}
        </div>
      )}

      {viewMode === 'map' ? (
        <div
          ref={containerRef}
          style={{ width: '100%', height: `${height}px`, borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--border)' }}
        />
      ) : (
        <div style={{ display: 'grid', gap: '0.6rem', maxHeight: `${height}px`, overflowY: 'auto' }}>
          {reports.length === 0 ? (
            <p style={{ color: 'var(--text-dim)', margin: '1rem 0' }}>No incident reports match the current filters.</p>
          ) : (
            reports.map((r) => {
              const coords = getCoords(r) || getCoords(r.coordinates)
              return (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', padding: '0.7rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-dark)' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <UrgencyBadge level={r.urgencyLevel} score={r.urgencyScore} />
                      <strong style={{ textTransform: 'capitalize' }}>{r.issueType}</strong>
                      {r.clusterId && <span style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 600 }}>CLUSTER</span>}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                      {r.location || 'Unspecified'} · {coords ? 'Coordinates attached' : 'No GPS coordinates'}
                    </div>
                  </div>
                  <Link to={`/report/${r.id}`} className="btn-secondary" style={{ textDecoration: 'none', padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}>
                    Details
                  </Link>
                </div>
              )
            })
          )}
        </div>
      )}

      {!selectable && (
        <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap', marginTop: '0.65rem', fontSize: '0.78rem', color: 'var(--text-dim)' }}>
          {Object.entries(URGENCY_MARKER_COLORS).map(([label, color]) => (
            <span key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: color, display: 'inline-block' }} />
              {label}
            </span>
          ))}
        </div>
      )}
    </section>
  )
}
