import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { addVolunteer } from '../firebase'
import { SKILL_OPTIONS } from '../utils/constants'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ToastContext'

export default function RegisterVolunteer() {
  const navigate = useNavigate()
  const { user, profile } = useAuth()
  const { showToast } = useToast()

  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState({
    name: profile?.displayName || '',
    location: '',
    selectedSkills: ['general'],
    available: true,
  })

  const toggleSkill = (skill) => {
    setFormData((prev) => {
      const exists = prev.selectedSkills.includes(skill)
      const next = exists ? prev.selectedSkills.filter((s) => s !== skill) : [...prev.selectedSkills, skill]
      return { ...prev, selectedSkills: next }
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.name.trim() || !formData.location.trim()) {
      showToast('Name and location are required.', 'error')
      return
    }
    if (formData.selectedSkills.length === 0) {
      showToast('Select at least one skill.', 'error')
      return
    }

    setLoading(true)
    try {
      const volunteerId = await addVolunteer({
        name: formData.name.trim(),
        location: formData.location.trim(),
        skills: formData.selectedSkills,
        available: formData.available,
        ownerUid: user?.uid || 'anonymous',
      })
      localStorage.setItem('volunteerId', volunteerId)
      showToast('Volunteer profile registered.', 'success')
      navigate('/tasks')
    } catch (error) {
      showToast(error.message || 'Failed to register volunteer.', 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page-container" style={{ maxWidth: '720px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Volunteer Registration</h1>
          <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-dim)', fontSize: '0.9rem' }}>
            Register your skills and general service area. Private addresses are never shown publicly.
          </p>
        </div>
        <button type="button" onClick={() => navigate(-1)} className="btn-secondary">&larr; Back</button>
      </header>

      <div className="card" style={{ padding: '1.5rem' }}>
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1.1rem' }}>
          <div className="form-grid-2">
            <div>
              <label htmlFor="vol-name" className="form-label">Full Name *</label>
              <input
                id="vol-name"
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="form-input"
                placeholder="Jane Doe"
              />
            </div>
            <div>
              <label htmlFor="vol-loc" className="form-label">General Service Area *</label>
              <input
                id="vol-loc"
                type="text"
                required
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                className="form-input"
                placeholder="Neighborhood or city"
              />
            </div>
          </div>

          <fieldset style={{ border: '1px solid var(--border)', borderRadius: '8px', padding: '0.85rem', margin: 0 }}>
            <legend style={{ fontSize: '0.86rem', fontWeight: 600, padding: '0 0.35rem' }}>Skills *</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '0.5rem' }}>
              {SKILL_OPTIONS.map((skill) => (
                <label key={skill} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.86rem', cursor: 'pointer', textTransform: 'capitalize' }}>
                  <input
                    type="checkbox"
                    checked={formData.selectedSkills.includes(skill)}
                    onChange={() => toggleSkill(skill)}
                  />
                  {skill}
                </label>
              ))}
            </div>
          </fieldset>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem' }}>
            <input
              type="checkbox"
              checked={formData.available}
              onChange={(e) => setFormData({ ...formData, available: e.target.checked })}
            />
            Currently available to receive task assignments
          </label>

          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? 'Registering...' : 'Complete Registration'}
          </button>
        </form>
      </div>
    </div>
  )
}
