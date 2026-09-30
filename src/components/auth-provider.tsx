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
      const u = await api.get<SafeUser>('/api/auth/me', { silentError: true })
      setUser(u)
      setPermissions(null)
    } catch {
      setUser(null)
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
