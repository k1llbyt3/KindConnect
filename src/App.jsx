import React from 'react'
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom'
import './index.css'

import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './components/ToastContext'
import ProtectedRoute from './components/ProtectedRoute'
import Navbar from './components/Navbar'
import { ROLES } from './utils/constants'

import RoleSelector from './pages/RoleSelector'
import AuthPage from './pages/AuthPage'
import SubmitReport from './pages/SubmitReport'
import Dashboard from './pages/Dashboard'
import ReportDetail from './pages/ReportDetail'
import VolunteerMatch from './pages/VolunteerMatch'
import RegisterVolunteer from './pages/RegisterVolunteer'
import MyTasks from './pages/MyTasks'
import VerifyTask from './pages/VerifyTask'
import LiveImpactFeed from './pages/LiveImpactFeed'
import PartnerNGO from './pages/PartnerNGO'
import ResourceFunding from './pages/ResourceFunding'

function NotFound() {
  return (
    <div className="page-container" style={{ maxWidth: '520px', textAlign: 'center', paddingTop: '8rem' }}>
      <div className="card" style={{ padding: '2.5rem' }}>
        <h1 style={{ marginTop: 0 }}>404 — Page Not Found</h1>
        <p style={{ color: 'var(--text-dim)', marginBottom: '1.5rem' }}>
          The requested KindConnect route does not exist.
        </p>
        <Link to="/" className="btn-primary" style={{ textDecoration: 'none' }}>Return Home</Link>
      </div>
    </div>
  )
}

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Navbar />
          <Routes>
            <Route path="/" element={<RoleSelector />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/impact-feed" element={<LiveImpactFeed />} />

            <Route path="/submit" element={<ProtectedRoute><SubmitReport /></ProtectedRoute>} />
            <Route path="/register" element={<ProtectedRoute><RegisterVolunteer /></ProtectedRoute>} />
            <Route path="/tasks" element={<ProtectedRoute><MyTasks /></ProtectedRoute>} />
            <Route path="/verify-task" element={<ProtectedRoute><VerifyTask /></ProtectedRoute>} />
            <Route path="/report/:id" element={<ProtectedRoute><ReportDetail /></ProtectedRoute>} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={[ROLES.COORDINATOR, ROLES.ADMIN, ROLES.PARTNER_NGO, ROLES.CITIZEN, ROLES.VOLUNTEER]}>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/match/:id"
              element={
                <ProtectedRoute allowedRoles={[ROLES.COORDINATOR, ROLES.ADMIN]}>
                  <VolunteerMatch />
                </ProtectedRoute>
              }
            />
            <Route
              path="/partner"
              element={
                <ProtectedRoute allowedRoles={[ROLES.PARTNER_NGO, ROLES.COORDINATOR, ROLES.ADMIN]}>
                  <PartnerNGO />
                </ProtectedRoute>
              }
            />
            <Route
              path="/funding"
              element={
                <ProtectedRoute allowedRoles={[ROLES.PARTNER_NGO, ROLES.COORDINATOR, ROLES.ADMIN]}>
                  <ResourceFunding />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  )
}

export default App
