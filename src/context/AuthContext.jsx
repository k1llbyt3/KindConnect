import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { observeAuth, getUserProfile, registerUser, loginUser, logoutUser } from '../firebase'
import { ROLES } from '../utils/constants'

const AuthContext = createContext(null)

export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [isDemo, setIsDemo] = useState(() => localStorage.getItem('kindconnect_demo_mode') === 'true')

  useEffect(() => {
    let active = true
    const unsub = observeAuth(async (firebaseUser) => {
      if (!active) return
      if (!firebaseUser) {
        if (localStorage.getItem('kindconnect_demo_mode') === 'true') {
          setUser({ uid: 'demo-user', email: 'demo@kindconnect.local', displayName: 'Demo Coordinator' })
          setProfile({ email: 'demo@kindconnect.local', displayName: 'Demo Coordinator', role: ROLES.COORDINATOR, organizationId: 'default' })
          setIsDemo(true)
        } else {
          setUser(null)
          setProfile(null)
          setIsDemo(false)
        }
        setLoading(false)
        return
      }
      localStorage.removeItem('kindconnect_demo_mode')
      setIsDemo(false)
      setUser(firebaseUser)
      try {
        const userProfile = await getUserProfile(firebaseUser.uid)
        if (active) setProfile(userProfile)
      } catch (err) {
        console.warn('Could not load user profile:', err.message)
        if (active) setProfile(null)
      } finally {
        if (active) setLoading(false)
      }
    })
    return () => {
      active = false
      unsub()
    }
  }, [])

  const enterDemoMode = useCallback((demoRole = ROLES.COORDINATOR) => {
    localStorage.setItem('kindconnect_demo_mode', 'true')
    setIsDemo(true)
    setUser({ uid: 'demo-user', email: 'demo@kindconnect.local', displayName: 'Demo User' })
    setProfile({ email: 'demo@kindconnect.local', displayName: 'Demo User', role: demoRole, organizationId: 'default' })
  }, [])

  const register = useCallback(async (payload) => {
    localStorage.removeItem('kindconnect_demo_mode')
    setIsDemo(false)
    const res = await registerUser(payload)
    setUser(res.user)
    setProfile(res.profile)
    return res
  }, [])

  const login = useCallback(async (payload) => {
    localStorage.removeItem('kindconnect_demo_mode')
    setIsDemo(false)
    const res = await loginUser(payload)
    setUser(res.user)
    setProfile(res.profile)
    return res
  }, [])

  const logout = useCallback(async () => {
    localStorage.removeItem('kindconnect_demo_mode')
    setIsDemo(false)
    try {
      await logoutUser()
    } catch {
      // Ignore if demo-only session
    }
    setUser(null)
    setProfile(null)
  }, [])

  const role = profile?.role || null
  const isCoordinatorOrAdmin = role === ROLES.COORDINATOR || role === ROLES.ADMIN
  const isPartnerOrCoordinator = role === ROLES.PARTNER_NGO || isCoordinatorOrAdmin

  return (
    <AuthContext.Provider value={{
      user,
      profile,
      role,
      loading,
      isDemo,
      isAuthenticated: Boolean(user),
      isCoordinatorOrAdmin,
      isPartnerOrCoordinator,
      enterDemoMode,
      register,
      login,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
