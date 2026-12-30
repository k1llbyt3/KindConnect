import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { doc, updateDoc } from 'firebase/firestore'
import {
  db,
  subscribeToClusters,
  subscribeToResources,
  subscribeToResourceRequests,
  subscribeToAllocations,
  addResourceItem,
  addResourceRequest,
  allocateResourceAtomic,
  distributeAllocationAtomic,
  rejectResourceRequest,
} from '../firebase'
import { generateGrantProposal } from '../gemini'
import { calculateAllocationRecommendations } from '../utils/decisionEngine'
import { RESOURCE_CATEGORIES, RESOURCE_CATEGORY_MAP } from '../utils/constants'
import { useToast } from '../components/ToastContext'
import LoadingSpinner from '../components/LoadingSpinner'

export default function ResourceFunding() {
  const { showToast } = useToast()
  const [clusters, setClusters] = useState([])
  const [inventory, setInventory] = useState([])
  const [requests, setRequests] = useState([])
  const [allocations, setAllocations] = useState([])
  const [loading, setLoading] = useState(true)
  const [generatingFor, setGeneratingFor] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const [newStock, setNewStock] = useState({
    itemName: '',
    category: 'drinking_water',
    unit: 'liters',
    availableQuantity: '',
    location: '',
    organizationId: 'default',
  })

  const [newRequest, setNewRequest] = useState({
    itemName: '',
    category: 'drinking_water',
    unit: 'liters',
    requestedQuantity: '',
    urgencyLevel: 'High',
    location: '',
  })

  useEffect(() => {
    const unsubs = [
      subscribeToClusters((data) => { setClusters(data); setLoading(false) }, () => setLoading(false)),
      subscribeToResources(setInventory),
      subscribeToResourceRequests(setRequests),
      subscribeToAllocations(setAllocations),
    ]
    return () => unsubs.forEach((u) => typeof u === 'function' && u())
  }, [])

  const recommendations = useMemo(
    () => calculateAllocationRecommendations(inventory, requests),
    [inventory, requests]
  )

  const handleAddStock = async (e) => {
    e.preventDefault()
    if (!newStock.itemName.trim() || Number(newStock.availableQuantity) < 0 || newStock.availableQuantity === '') {
      showToast('Enter item name and a non-negative quantity.', 'error')
      return
    }
    try {
      await addResourceItem(newStock)
      setNewStock((prev) => ({ ...prev, itemName: '', availableQuantity: '', location: '' }))
      showToast('Inventory item added.', 'success')
    } catch (err) {
      showToast(err.message || 'Failed to add stock.', 'error')
    }
  }

  const handleAddRequest = async (e) => {
    e.preventDefault()
    if (!newRequest.itemName.trim() || Number(newRequest.requestedQuantity) <= 0) {
      showToast('Enter item name and positive requested quantity.', 'error')
      return
    }
    try {
      await addResourceRequest(newRequest)
      setNewRequest((prev) => ({ ...prev, itemName: '', requestedQuantity: '', location: '' }))
      showToast('Resource request logged.', 'success')
    } catch (err) {
      showToast(err.message || 'Failed to submit request.', 'error')
    }
  }

  const handleApproveAllocation = async (rec, alloc) => {
    setBusyId(`${rec.requestId}-${alloc.inventoryId}`)
    try {
      await allocateResourceAtomic({
        resourceId: alloc.inventoryId,
        requestId: rec.requestId,
        quantity: alloc.quantity,
        note: `Approved recommendation for ${rec.urgencyLevel} request`,
      })
      showToast(`Reserved ${alloc.quantity} ${alloc.unit} atomically.`, 'success')
    } catch (err) {
      showToast(err.message || 'Allocation failed.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleDistribute = async (allocationId) => {
    setBusyId(allocationId)
    try {
      await distributeAllocationAtomic(allocationId)
      showToast('Marked as distributed; inventory balances updated.', 'success')
    } catch (err) {
      showToast(err.message || 'Distribution update failed.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleRejectRequest = async (requestId) => {
    setBusyId(requestId)
    try {
      await rejectResourceRequest(requestId, 'Rejected by coordinator review')
      showToast('Request marked rejected.', 'info')
    } catch (err) {
      showToast(err.message || 'Failed to reject request.', 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleGenerateGrant = async (cluster) => {
    setGeneratingFor(cluster.id)
    try {
      const grant = await generateGrantProposal(cluster)
      await updateDoc(doc(db, 'clusters', cluster.id), { grantProposal: grant })
      showToast('Draft proposal generated. Review before external submission.', 'success')
    } catch (err) {
      showToast(err.message || 'Failed to generate draft proposal.', 'error')
    } finally {
      setGeneratingFor(null)
    }
  }

  const categoryUnits = (catId) => RESOURCE_CATEGORY_MAP[catId]?.allowedUnits || ['units']

  return (
    <div className="page-container">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Resource Allocation &amp; Shortage Intelligence</h1>
          <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-dim)', fontSize: '0.9rem' }}>
            Track inventory, calculate shortages, approve atomic allocations, and draft funding briefs.
          </p>
        </div>
        <Link to="/dashboard" className="btn-secondary" style={{ textDecoration: 'none' }}>&larr; Dashboard</Link>
      </header>

      {/* Inventory & Request Entry Forms */}
      <div className="form-grid-2" style={{ marginBottom: '1.5rem' }}>
        <section className="card" style={{ padding: '1.25rem' }}>
          <h2 style={{ margin: '0 0 0.75rem 0', fontSize: '1.05rem' }}>Add NGO Resource Inventory</h2>
          <form onSubmit={handleAddStock} style={{ display: 'grid', gap: '0.65rem' }}>
            <input className="form-input" placeholder="Item name (e.g. Bottled Water)" value={newStock.itemName} onChange={(e) => setNewStock({ ...newStock, itemName: e.target.value })} />
            <div className="form-grid-2">
              <select
                className="form-input"
                value={newStock.category}
                onChange={(e) => {
                  const cat = e.target.value
                  setNewStock({ ...newStock, category: cat, unit: RESOURCE_CATEGORY_MAP[cat]?.defaultUnit || 'units' })
                }}
              >
                {RESOURCE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select className="form-input" value={newStock.unit} onChange={(e) => setNewStock({ ...newStock, unit: e.target.value })}>
                {categoryUnits(newStock.category).map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div className="form-grid-2">
              <input type="number" min="0" className="form-input" placeholder="Available Qty" value={newStock.availableQuantity} onChange={(e) => setNewStock({ ...newStock, availableQuantity: e.target.value })} />
              <input className="form-input" placeholder="Warehouse / Location" value={newStock.location} onChange={(e) => setNewStock({ ...newStock, location: e.target.value })} />
            </div>
            <button type="submit" className="btn-primary">Add to Inventory</button>
          </form>
        </section>

        <section className="card" style={{ padding: '1.25rem' }}>
          <h2 style={{ margin: '0 0 0.75rem 0', fontSize: '1.05rem' }}>Log Resource Request</h2>
          <form onSubmit={handleAddRequest} style={{ display: 'grid', gap: '0.65rem' }}>
            <input className="form-input" placeholder="Item needed" value={newRequest.itemName} onChange={(e) => setNewRequest({ ...newRequest, itemName: e.target.value })} />
            <div className="form-grid-2">
              <select
                className="form-input"
                value={newRequest.category}
                onChange={(e) => {
                  const cat = e.target.value
                  setNewRequest({ ...newRequest, category: cat, unit: RESOURCE_CATEGORY_MAP[cat]?.defaultUnit || 'units' })
                }}
              >
                {RESOURCE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select className="form-input" value={newRequest.unit} onChange={(e) => setNewRequest({ ...newRequest, unit: e.target.value })}>
                {categoryUnits(newRequest.category).map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div className="form-grid-2">
              <input type="number" min="1" className="form-input" placeholder="Requested Qty" value={newRequest.requestedQuantity} onChange={(e) => setNewRequest({ ...newRequest, requestedQuantity: e.target.value })} />
              <select className="form-input" value={newRequest.urgencyLevel} onChange={(e) => setNewRequest({ ...newRequest, urgencyLevel: e.target.value })}>
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <input className="form-input" placeholder="Target location" value={newRequest.location} onChange={(e) => setNewRequest({ ...newRequest, location: e.target.value })} />
            <button type="submit" className="btn-secondary">Submit Resource Request</button>
          </form>
        </section>
      </div>

      {/* Allocation Recommendations */}
      <section className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <h2 style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem' }}>Allocation Recommendations &amp; Shortages</h2>
        {recommendations.length === 0 ? (
          <p style={{ color: 'var(--text-dim)', margin: 0 }}>No open resource requests awaiting allocation.</p>
        ) : (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {recommendations.map((rec) => (
              <div key={rec.requestId} style={{ padding: '0.9rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-dark)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <strong style={{ textTransform: 'capitalize' }}>{rec.category.replace(/_/g, ' ')}</strong> ({rec.urgencyLevel}) — Need: {rec.neededQuantity} {rec.unit}
                    {rec.shortageQuantity > 0 && (
                      <span style={{ color: 'var(--critical)', fontWeight: 600, marginLeft: '0.6rem' }}>
                        Shortage: {rec.shortageQuantity} {rec.unit}
                      </span>
                    )}
                  </div>
                  <button type="button" onClick={() => handleRejectRequest(rec.requestId)} disabled={busyId === rec.requestId} className="btn-secondary" style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem' }}>
                    Reject
                  </button>
                </div>

                {rec.allocations.length === 0 ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--critical)', margin: '0.5rem 0 0 0' }}>
                    No matching stock in compatible unit ({rec.unit}) currently available.
                  </p>
                ) : (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
                    {rec.allocations.map((alloc) => (
                      <button
                        key={alloc.inventoryId}
                        type="button"
                        disabled={busyId === `${rec.requestId}-${alloc.inventoryId}`}
                        onClick={() => handleApproveAllocation(rec, alloc)}
                        className="btn-primary"
                        style={{ fontSize: '0.8rem', padding: '0.35rem 0.7rem' }}
                      >
                        Approve &amp; Reserve {alloc.quantity} {alloc.unit} from {alloc.itemName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Current Inventory Table */}
      <section className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <h2 style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem' }}>Current Inventory ({inventory.length})</h2>
        <div className="reports-table-container">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                <th>Available</th>
                <th>Reserved</th>
                <th>Unallocated</th>
                <th>Distributed</th>
                <th>Unit</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              {inventory.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.itemName}</strong></td>
                  <td style={{ textTransform: 'capitalize' }}>{item.category?.replace(/_/g, ' ')}</td>
                  <td>{item.availableQuantity}</td>
                  <td>{item.reservedQuantity}</td>
                  <td>{Math.max(0, (item.availableQuantity || 0) - (item.reservedQuantity || 0))}</td>
                  <td>{item.distributedQuantity}</td>
                  <td>{item.unit}</td>
                  <td>{item.location || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {inventory.length === 0 && <p style={{ color: 'var(--text-dim)', padding: '1rem 0', margin: 0 }}>No inventory items recorded yet.</p>}
        </div>
      </section>

      {/* Allocation History */}
      {allocations.length > 0 && (
        <section className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
          <h2 style={{ margin: '0 0 0.75rem 0', fontSize: '1.1rem' }}>Transfer &amp; Distribution History</h2>
          <div className="reports-table-container">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Quantity</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((a) => (
                  <tr key={a.id}>
                    <td>{a.itemName}</td>
                    <td>{a.quantity} {a.unit}</td>
                    <td style={{ textTransform: 'capitalize' }}>{a.status}</td>
                    <td>
                      {a.status === 'reserved' ? (
                        <button type="button" onClick={() => handleDistribute(a.id)} disabled={busyId === a.id} className="btn-secondary" style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem' }}>
                          Mark Distributed
                        </button>
                      ) : (
                        <span style={{ color: 'var(--low)', fontSize: '0.82rem', fontWeight: 600 }}>Distributed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Crisis Cluster Draft Proposals */}
      <section>
        <h2 style={{ fontSize: '1.2rem', margin: '0 0 0.75rem 0' }}>Draft Micro-Grant Proposals (Cluster-Linked)</h2>
        {loading ? (
          <LoadingSpinner />
        ) : clusters.length === 0 ? (
          <div className="card" style={{ padding: '1.5rem', color: 'var(--text-dim)' }}>No active crisis clusters.</div>
        ) : (
          <div style={{ display: 'grid', gap: '1rem' }}>
            {clusters.map((c) => (
              <div key={c.id} className="card" style={{ padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <div>
                    <h3 style={{ margin: 0, textTransform: 'capitalize' }}>{c.issueType} Cluster — {c.location}</h3>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-dim)' }}>
                      Urgency: {c.urgencyLevel} · Reported affected: {c.combinedAffectedCount}
                    </div>
                  </div>
                  {!c.grantProposal && (
                    <button type="button" onClick={() => handleGenerateGrant(c)} disabled={generatingFor === c.id} className="btn-primary">
                      {generatingFor === c.id ? <><LoadingSpinner />Drafting...</> : 'Generate Draft Proposal'}
                    </button>
                  )}
                </div>

                {c.grantProposal && (
                  <div style={{ background: 'var(--bg-dark)', border: '1px solid var(--border)', borderLeft: '3px solid var(--accent-secondary)', borderRadius: '8px', padding: '1rem' }}>
                    <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--high)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                      Draft — Requires Budget Verification &amp; Approval
                    </div>
                    <h4 style={{ margin: '0 0 0.4rem 0' }}>{c.grantProposal.title}</h4>
                    <p style={{ margin: '0 0 0.4rem 0', fontSize: '0.88rem' }}>{c.grantProposal.executiveSummary}</p>
                    <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-dim)' }}>
                      <strong>Estimated Cost:</strong> {c.grantProposal.estimatedCostUSD != null ? `$${c.grantProposal.estimatedCostUSD}` : 'To be verified against supplier quotes'}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
