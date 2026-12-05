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

  // Replace the auth check effect with this:
  React.useEffect(() => {
    let retryCount = 0
    let cancelled = false

    async function checkAuth() {
      try {
        const res = await fetch('/api/auth/me')
        if (cancelled) return

        if (res.ok) {
          const json = await res.json()
          if (cancelled) return
          setUser(json.data ?? null)
          // CRITICAL: permissions must be set here too — same as refresh().
          // This effect used to set only the user, so after every page reload
          // permissions stayed null and every view fell back to the hardcoded
          // role defaults, making role overrides saved in Roles & Permissions
          // look "not effective" (e.g. POS access granted to a role still
          // showed "You don't have permission").
          setPermissions(Array.isArray(json.permissions) ? json.permissions : null)
          setLoading(false)
        } else if (res.status === 401) {
          // Only set user=null after 2 consecutive failures (network glitch protection)
          retryCount++
          if (retryCount >= 2) {
            setUser(null)
            setPermissions(null)
            setLoading(false)
          } else {
            // Retry after 1 second
            setTimeout(checkAuth, 1000)
          }
        } else {
          // Server error (500, 502, etc.) — don't log out, just retry
          retryCount++
          if (retryCount >= 3) {
            setUser(null)
            setPermissions(null)
            setLoading(false)
          } else {
            setTimeout(checkAuth, 1500)
          }
        }
      } catch {
        // Network error — don't log out, retry
        retryCount++
        if (retryCount >= 3) {
          setUser(null)
          setPermissions(null)
          setLoading(false)
        } else {
          setTimeout(checkAuth, 1500)
        }
      }
    }

    checkAuth()
    return () => { cancelled = true }
  }, [])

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
