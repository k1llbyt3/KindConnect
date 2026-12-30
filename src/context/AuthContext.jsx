import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { observeAuth, getUserProfile, registerUser, loginUser, logoutUser } from '../firebase'
import { ROLES } from '../utils/constants'

const AuthContext = createContext(null)

export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const unsub = observeAuth(async (firebaseUser) => {
      if (!active) return
      if (!firebaseUser) {
        setUser(null)
        setProfile(null)
        setLoading(false)
        return
      }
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

  const register = useCallback(async (payload) => {
    const res = await registerUser(payload)
    setUser(res.user)
    setProfile(res.profile)
    return res
  }, [])

  const login = useCallback(async (payload) => {
    const res = await loginUser(payload)
    setUser(res.user)
    setProfile(res.profile)
    return res
  }, [])

  const logout = useCallback(async () => {
    await logoutUser()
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
      isAuthenticated: Boolean(user),
      isCoordinatorOrAdmin,
      isPartnerOrCoordinator,
      register,
      login,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
