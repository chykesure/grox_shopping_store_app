'use client'

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  X, Lock, Shield, Users, Activity, Database, Settings as SettingsIcon,
  Eye, EyeOff, Trash2, Plus, RefreshCw, AlertTriangle, CheckCircle2,
  Server, Cpu, HardDrive, Wifi,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'

const DEV_PASSWORD = '1003'

interface DevUser {
  id: string
  username: string
  email: string
  role: string
  status: string
  lastLogin: string | null
}

export function DevDashboard() {
  const [open, setOpen] = React.useState(false)
  const [authenticated, setAuthenticated] = React.useState(false)
  const [password, setPassword] = React.useState('')
  const [showPassword, setShowPassword] = React.useState(false)
  const [activeTab, setActiveTab] = React.useState<'users' | 'system' | 'security'>('users')

  // Users state
  const [users, setUsers] = React.useState<DevUser[]>([])
  const [loadingUsers, setLoadingUsers] = React.useState(false)
  const [newUser, setNewUser] = React.useState({ username: '', email: '', phone: '', role: 'CASHIER', password: '' })

  // System state
  const [systemStats, setSystemStats] = React.useState<any>(null)
  const [loadingStats, setLoadingStats] = React.useState(false)

  // Listen for Ctrl+Alt+G
  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        setOpen(true)
      }
      if (e.key === 'Escape' && open) {
        setOpen(false)
        setAuthenticated(false)
        setPassword('')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open])

  function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    if (password === DEV_PASSWORD) {
      setAuthenticated(true)
      toast.success('Developer access granted')
      loadUsers()
      loadSystemStats()
    } else {
      toast.error('Invalid developer password')
      setPassword('')
    }
  }

  async function loadUsers() {
    setLoadingUsers(true)
    try {
      const res = await fetch('/api/users')
      const data = await res.json()
      const list = Array.isArray(data) ? data : (data?.data || data?.items || [])
      setUsers(list)
    } catch {
      toast.error('Failed to load users')
    } finally {
      setLoadingUsers(false)
    }
  }

  async function loadSystemStats() {
    setLoadingStats(true)
    try {
      const res = await fetch('/api/dashboard')
      const data = await res.json()
      setSystemStats(data?.data || data)
    } catch {
      // Non-critical
    } finally {
      setLoadingStats(false)
    }
  }

  async function createUser() {
    if (!newUser.username || !newUser.password) {
      toast.error('Username and password required')
      return
    }
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: newUser.username,
          email: newUser.email || `${newUser.username}@local.dev`,
          phone: newUser.phone || '000-000',
          role: newUser.role,
          password: newUser.password,
          fullName: newUser.username,
        }),
      })
      if (res.ok) {
        toast.success(`User ${newUser.username} created`)
        setNewUser({ username: '', email: '', phone: '', role: 'CASHIER', password: '' })
        loadUsers()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Failed to create user')
      }
    } catch {
      toast.error('Failed to create user')
    }
  }

  async function resetPassword(userId: string, username: string) {
    const newPass = prompt(`Enter new password for ${username}:`)
    if (!newPass) return
    try {
      const res = await fetch(`/api/users/${userId}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPass }),
      })
      if (res.ok) {
        toast.success(`Password reset for ${username}`)
      } else {
        toast.error('Failed to reset password')
      }
    } catch {
      toast.error('Failed to reset password')
    }
  }

  if (!open) return null

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={() => { setOpen(false); setAuthenticated(false); setPassword('') }}
      >
        <motion.div
          initial={{ scale: 0.9, y: 20 }}
          animate={{ scale: 1, y: 0 }}
          exit={{ scale: 0.9, y: 20 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-4xl max-h-[85vh] overflow-hidden rounded-2xl glass-strong border border-border/60 shadow-2xl flex flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-border/40 bg-brand-soft">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-brand-gradient flex items-center justify-center">
                <Shield className="h-4 w-4 text-white" />
              </div>
              <div>
                <div className="text-sm font-bold">Developer Dashboard</div>
                <div className="text-[10px] text-muted-foreground">Grox POS System Control Panel</div>
              </div>
            </div>
            <Button variant="ghost" size="icon" onClick={() => { setOpen(false); setAuthenticated(false); setPassword('') }}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          {!authenticated ? (
            /* Password gate */
            <div className="flex-1 flex items-center justify-center p-8">
              <form onSubmit={handleAuth} className="w-full max-w-xs space-y-4">
                <div className="text-center">
                  <Lock className="h-12 w-12 text-primary mx-auto mb-3" />
                  <h3 className="text-lg font-semibold">Developer Access</h3>
                  <p className="text-xs text-muted-foreground mt-1">Enter developer password to continue</p>
                </div>
                <div>
                  <Label className="text-xs">Password</Label>
                  <div className="relative">
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      autoFocus
                      className="pr-9"
                    />
                    <button type="button" onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button type="submit" className="w-full">Unlock</Button>
                <p className="text-center text-[10px] text-muted-foreground">Press Esc to close</p>
              </form>
            </div>
          ) : (
            /* Dashboard content */
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Tabs */}
              <div className="flex border-b border-border/40 px-6">
                {[
                  { id: 'users', label: 'User Management', icon: Users },
                  { id: 'system', label: 'System Monitor', icon: Activity },
                  { id: 'security', label: 'Security', icon: Shield },
                ].map(tab => {
                  const Icon = tab.icon
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === tab.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" /> {tab.label}
                    </button>
                  )
                })}
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                {/* Users tab */}
                {activeTab === 'users' && (
                  <div className="space-y-4">
                    {/* Create user */}
                    <Card>
                      <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Plus className="h-4 w-4" /> Create New User</CardTitle></CardHeader>
                      <CardContent className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <Label className="text-xs">Username</Label>
                          <Input value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} placeholder="e.g. cashier2" />
                        </div>
                        <div>
                          <Label className="text-xs">Email</Label>
                          <Input value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} placeholder="user@local.dev" />
                        </div>
                        <div>
                          <Label className="text-xs">Phone</Label>
                          <Input value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} placeholder="0803 123 4567" />
                        </div>
                        <div>
                          <Label className="text-xs">Role</Label>
                          <Select value={newUser.role} onValueChange={(v) => setNewUser({ ...newUser, role: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="ADMIN">Admin</SelectItem>
                              <SelectItem value="MANAGER">Manager</SelectItem>
                              <SelectItem value="CASHIER">Cashier</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-xs">Password</Label>
                          <Input type="password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} placeholder="Set password" />
                        </div>
                        <div className="sm:col-span-2">
                          <Button onClick={createUser} className="w-full">
                            <Plus className="h-4 w-4" /> Create User
                          </Button>
                        </div>
                      </CardContent>
                    </Card>

                    {/* User list */}
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-sm flex items-center justify-between">
                          <span className="flex items-center gap-2"><Users className="h-4 w-4" /> System Users</span>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={loadUsers}>
                            <RefreshCw className="h-3.5 w-3.5" />
                          </Button>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-0">
                        {loadingUsers ? (
                          <div className="p-4 text-center text-sm text-muted-foreground">Loading users...</div>
                        ) : (
                          <div className="divide-y divide-border/30">
                            {users.map(u => (
                              <div key={u.id} className="flex items-center justify-between p-3 hover:bg-accent/30">
                                <div className="flex items-center gap-3">
                                  <div className="h-8 w-8 rounded-full bg-brand-gradient flex items-center justify-center text-white text-xs font-bold">
                                    {u.username.charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <div className="text-sm font-medium">{u.username}</div>
                                    <div className="text-[10px] text-muted-foreground">{u.email}</div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Badge variant="outline" className={`text-[10px] ${
                                    u.role === 'ADMIN' ? 'bg-violet-500/10 text-violet-500 border-violet-500/30' :
                                    u.role === 'MANAGER' ? 'bg-blue-500/10 text-blue-500 border-blue-500/30' :
                                    'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                                  }`}>{u.role}</Badge>
                                  <Badge variant="outline" className={`text-[10px] ${u.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'}`}>
                                    {u.status}
                                  </Badge>
                                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => resetPassword(u.id, u.username)}>
                                    Reset Password
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                )}

                {/* System tab */}
                {activeTab === 'system' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        { label: 'Products', value: systemStats?.totalProducts || '...', icon: Database, color: 'text-blue-500' },
                        { label: 'Sales', value: systemStats?.totalSales || '...', icon: Activity, color: 'text-emerald-500' },
                        { label: 'Stock Items', value: systemStats?.totalStock || '...', icon: HardDrive, color: 'text-amber-500' },
                        { label: 'Server', value: 'Running', icon: Server, color: 'text-violet-500' },
                      ].map(stat => {
                        const Icon = stat.icon
                        return (
                          <Card key={stat.label}>
                            <CardContent className="p-3">
                              <Icon className={`h-5 w-5 ${stat.color} mb-2`} />
                              <div className="text-lg font-bold">{stat.value}</div>
                              <div className="text-[10px] text-muted-foreground">{stat.label}</div>
                            </CardContent>
                          </Card>
                        )
                      })}
                    </div>

                    <Card>
                      <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Cpu className="h-4 w-4" /> System Information</CardTitle></CardHeader>
                      <CardContent className="space-y-2 text-sm">
                        <div className="flex justify-between"><span className="text-muted-foreground">App Version</span><span className="font-mono">0.2.1</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Environment</span><span className="font-mono">{process.env.NODE_ENV || 'development'}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Next.js</span><span className="font-mono">16.3.6</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Database</span><span className="font-mono">SQLite</span></div>
                        <Separator className="my-2" />
                        <div className="flex justify-between"><span className="text-muted-foreground">Server Port</span><span className="font-mono">{typeof window !== 'undefined' ? window.location.port : '3000'}</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Base URL</span><span className="font-mono text-xs">{typeof window !== 'undefined' ? window.location.origin : ''}</span></div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Wifi className="h-4 w-4" /> API Health Check</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        {['products', 'sales', 'stock-current', 'auth/me'].map(endpoint => (
                          <div key={endpoint} className="flex items-center justify-between text-sm">
                            <span className="font-mono text-xs">/api/{endpoint}</span>
                            <button
                              onClick={async () => {
                                try {
                                  const start = Date.now()
                                  await fetch(`/api/${endpoint}`)
                                  const ms = Date.now() - start
                                  toast.success(`${endpoint}: ${ms}ms`)
                                } catch {
                                  toast.error(`${endpoint}: failed`)
                                }
                              }}
                              className="text-xs text-primary hover:underline"
                            >
                              Test
                            </button>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  </div>
                )}

                {/* Security tab */}
                {activeTab === 'security' && (
                  <div className="space-y-4">
                    <Card>
                      <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Shield className="h-4 w-4" /> Security Status</CardTitle></CardHeader>
                      <CardContent className="space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            <span className="text-sm">Password Hashing</span>
                          </div>
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-500">scrypt</Badge>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            <span className="text-sm">JWT Authentication</span>
                          </div>
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-500">active</Badge>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            <span className="text-sm">HTTP-only Cookies</span>
                          </div>
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-500">enabled</Badge>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            <span className="text-sm">Role-based Access</span>
                          </div>
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-500">3 roles</Badge>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-amber-500" />
                            <span className="text-sm">Login Lockout</span>
                          </div>
                          <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-500">disabled</Badge>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            <span className="text-sm">CSP Headers</span>
                          </div>
                          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-500">enabled</Badge>
                        </div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Lock className="h-4 w-4" /> Security Actions</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <Button variant="outline" className="w-full justify-start" onClick={() => {
                          fetch('/api/users').then(r => r.json()).then(data => {
                            const count = Array.isArray(data) ? data.length : (data?.data?.length || 0)
                            toast.info(`${count} active users in the system`)
                          })
                        }}>
                          <Users className="h-4 w-4" /> View Active Sessions
                        </Button>
                        <Button variant="outline" className="w-full justify-start" onClick={() => {
                          localStorage.clear()
                          sessionStorage.clear()
                          toast.success('All local data cleared')
                        }}>
                          <Trash2 className="h-4 w-4" /> Clear Local Storage
                        </Button>
                        <Button variant="outline" className="w-full justify-start" onClick={() => {
                          window.location.reload()
                        }}>
                          <RefreshCw className="h-4 w-4" /> Force App Reload
                        </Button>
                        <Button variant="destructive" className="w-full justify-start" onClick={() => {
                          if (confirm('This will sign out ALL users. Continue?')) {
                            fetch('/api/auth/logout', { method: 'POST' }).then(() => {
                              toast.success('All sessions cleared')
                              setTimeout(() => window.location.href = '/', 1000)
                            })
                          }
                        }}>
                          <AlertTriangle className="h-4 w-4" /> Force Logout All Users
                        </Button>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader><CardTitle className="text-sm flex items-center gap-2"><SettingsIcon className="h-4 w-4" /> Quick Settings</CardTitle></CardHeader>
                      <CardContent className="space-y-2 text-sm">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Session Timeout</span>
                          <span>7 days</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Password Min Length</span>
                          <span>6 chars</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Hash Algorithm</span>
                          <span>scrypt (64-byte)</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">JWT Expiry</span>
                          <span>7 days</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Cookie SameSite</span>
                          <span>lax</span>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}