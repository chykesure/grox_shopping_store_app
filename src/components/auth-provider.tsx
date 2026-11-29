// Grox Supermarket — client-side auth context
'use client'

import * as React from 'react'
import { api } from '@/lib/fetcher'
import type { SafeUser } from '@/lib/types'

interface AuthContextValue {
  user: SafeUser | null
  permissions: string[] | null
  loading: boolean
  login: (emailOrUsername: string, password: string) => Promise<SafeUser>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = React.createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<SafeUser | null>(null)
  const [permissions, setPermissions] = React.useState<string[] | null>(null)
  const [loading, setLoading] = React.useState(true)

  const refresh = React.useCallback(async () => {
    try {
      // /me now returns the caller's effective permissions alongside the user,
      // so RBAC role changes survive page reloads (they used to be lost here —
      // permissions were reset to null and every view fell back to defaults).
      const res = await fetch('/api/auth/me', { credentials: 'same-origin' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || 'Not authenticated')
      setUser(json.data)
      setPermissions(Array.isArray(json.permissions) ? json.permissions : null)
    } catch {
      setUser(null)
      setPermissions(null)
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    refresh()
  }, [refresh])

  const login = React.useCallback(
    async (emailOrUsername: string, password: string) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emailOrUsername, password }),
        credentials: 'include',
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || 'Login failed')
      setUser(json.data)
      setPermissions(json.permissions || null)
      return json.data as SafeUser
    },
    []
  )

  const logout = React.useCallback(async () => {
    await api.post('/api/auth/logout')
    setUser(null)
    setPermissions(null)
    window.location.href = '/'
  }, [])

  return (
    <AuthContext.Provider value={{ user, permissions, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = React.useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
