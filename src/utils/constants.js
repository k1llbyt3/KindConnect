export const ISSUE_TYPES = [
  'water', 'food', 'medical', 'shelter', 'safety', 'infrastructure', 'other'
]

export const SKILL_OPTIONS = [
  'medical', 'construction', 'counseling', 'logistics',
  'teaching', 'driving', 'admin', 'translation', 'tech', 'general'
]

export const SPECIALIZED_ISSUES = {
  medical: ['medical'],
  safety: ['counseling', 'general', 'security', 'search_rescue'],
}

export const ROLES = {
  CITIZEN: 'citizen',
  VOLUNTEER: 'volunteer',
  COORDINATOR: 'coordinator',
  PARTNER_NGO: 'partner_ngo',
  ADMIN: 'admin',
}

export const SELF_ASSIGNABLE_ROLES = [ROLES.CITIZEN, ROLES.VOLUNTEER]

export const TASK_STATUSES = ['assigned', 'accepted', 'in_progress', 'completed']

export const VALID_TASK_TRANSITIONS = {
  assigned: ['accepted'],
  accepted: ['in_progress'],
  in_progress: ['completed'],
  completed: [],
}

export const REPORT_STATUSES = ['open', 'assigned', 'in_progress', 'completed', 'resolved']

export const URGENCY_LEVELS = { Critical: 80, High: 60, Medium: 40, Low: 0 }

export const URGENCY_SCORING_VERSION = '2.0.0'

export const URGENCY_COLORS = {
  Critical: { bg: '#fef2f2', text: '#dc2626', border: '#fca5a5' },
  High:     { bg: '#fff7ed', text: '#ea580c', border: '#fdba74' },
  Medium:   { bg: '#fefce8', text: '#ca8a04', border: '#fde047' },
  Low:      { bg: '#f0fdf4', text: '#16a34a', border: '#86efac' },
  Pending:  { bg: '#f8fafc', text: '#64748b', border: '#cbd5e1' },
}

export const SKILL_TO_ISSUE_MAP = {
  water:          ['construction', 'tech', 'logistics', 'general'],
  food:           ['logistics', 'driving', 'general'],
  medical:        ['medical', 'counseling'],
  shelter:        ['construction', 'logistics', 'general'],
  safety:         ['counseling', 'search_rescue', 'security', 'general'],
  infrastructure: ['construction', 'tech', 'general'],
  other:          ['general', 'logistics'],
}

export const MATCH_WEIGHTS = {
  skills: 0.35,
  proximity: 0.25,
  availability: 0.15,
  reliability: 0.15,
  workload: 0.10,
}

export const RESOURCE_CATEGORIES = [
  { id: 'food', label: 'Food', defaultUnit: 'meals', allowedUnits: ['meals', 'kg', 'packs', 'crates'] },
  { id: 'drinking_water', label: 'Drinking Water', defaultUnit: 'liters', allowedUnits: ['liters', 'gallons', 'bottles'] },
  { id: 'medical_supplies', label: 'Medical Supplies', defaultUnit: 'kits', allowedUnits: ['kits', 'boxes', 'units'] },
  { id: 'shelter_materials', label: 'Shelter Materials', defaultUnit: 'units', allowedUnits: ['units', 'tarps', 'tents', 'blankets'] },
  { id: 'transportation', label: 'Transportation', defaultUnit: 'vehicles', allowedUnits: ['vehicles', 'trips', 'liters_fuel'] },
  { id: 'essential_equipment', label: 'Essential Equipment', defaultUnit: 'units', allowedUnits: ['units', 'kits', 'sets'] },
]

export const RESOURCE_CATEGORY_MAP = Object.fromEntries(RESOURCE_CATEGORIES.map(c => [c.id, c]))
