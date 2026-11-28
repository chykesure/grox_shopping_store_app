// Grox Supermarket — Hidden Dev Dashboard
// Activated via Ctrl+Alt+G keyboard shortcut
// Password: 1003
// Shows real-time system stats from Supabase
'use client'

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Shield, Database, Users, ShoppingCart, Package, TrendingUp,
  AlertTriangle, Activity, Lock, X, RefreshCw, CheckCircle2,
  Server, HardDrive, Zap, Eye,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { api } from '@/lib/fetcher'
import { formatNGN, formatNGNCompact, formatNumber, formatDateTime } from '@/lib/constants'

interface DevStats {
  database: Record<string, number>
  users: Array<{
    id: string; username: string; email: string; role: string
    status: string; lastLogin: string | null; forcePasswordChange: boolean
    createdAt: string
  }>
  sales: { total: number; totalRevenue: number }
  stock: { totalItems: number; valueAtCost: number; valueAtRetail: number; lowStockCount: number }
  recentSales: Array<{
    id: string; invoiceNumber: string; total: number
    paymentMode: string; status: string; createdAt: string
  }>
  paymentBreakdown: Array<{ mode: string; count: number; total: number }>
  system: {
    timestamp: string; databaseUrl: string; authSecret: string; nodeEnv: string
  }
}

const DEV_PASSWORD = '1003'

export function DevDashboard() {
  const [open, setOpen] = React.useState(false)
  const [authenticated, setAuthenticated] = React.useState(false)
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState('')
  const [stats, setStats] = React.useState<DevStats | null>(null)
  const [loading, setLoading] = React.useState(false)

  // Keyboard shortcut: Ctrl+Alt+G
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
      // Escape to close
      if (e.key === 'Escape') {
        setOpen(false)
        setAuthenticated(false)
        setPassword('')
        setError('')
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // Fetch stats when authenticated
  const fetchStats = React.useCallback(async () => {
    if (!authenticated) return
    setLoading(true)
    try {
      const res = await fetch('/api/dev', {
        headers: { 'x-dev-auth': DEV_PASSWORD },
      })
      const body = await res.json()
      if (body.data) {
        setStats(body.data)
      }
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }, [authenticated])

  React.useEffect(() => {
    if (authenticated) fetchStats()
  }, [authenticated, fetchStats])

  const handleAuth = (e: React.FormEvent) => {
    e.preventDefault()
    if (password === DEV_PASSWORD) {
      setAuthenticated(true)
      setError('')
    } else {
      setError('Incorrect password')
    }
  }

  const tableLabels: Record<string, string> = {
    users: 'Users', categories: 'Categories', products: 'Products',
    stocks: 'Stock Records', sales: 'Sales', salesReturns: 'Sales Returns',
    ledgerEntries: 'Ledger Entries', customers: 'Customers',
    suppliers: 'Suppliers', purchases: 'Purchases', counters: 'Counters',
    company: 'Company', accounts: 'Accounts', employees: 'Employees',
    assets: 'Assets', stockMovements: 'Stock Movements',
  }

  if (!open) return null

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm overflow-y-auto"
      >
        {/* Header bar */}
        <div className="sticky top-0 z-10 bg-zinc-950/90 border-b border-zinc-800 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center">
              <Shield className="h-4 w-4 text-white" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">Dev Dashboard</div>
              <div className="text-[10px] text-zinc-500">
                {authenticated ? 'Authenticated' : 'Locked'} · Ctrl+Alt+G to toggle
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {authenticated && (
              <Button
                size="sm"
                variant="ghost"
                className="text-zinc-400 hover:text-white"
                onClick={fetchStats}
                disabled={loading}
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="text-zinc-400 hover:text-white"
              onClick={() => {
                setOpen(false)
                setAuthenticated(false)
                setPassword('')
                setError('')
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="max-w-6xl mx-auto p-4">
          {!authenticated ? (
            /* Password screen */
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="min-h-[60vh] flex items-center justify-center"
            >
              <Card className="w-full max-w-sm bg-zinc-900 border-zinc-800">
                <CardContent className="p-6">
                  <div className="text-center mb-6">
                    <div className="inline-flex h-12 w-12 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 items-center justify-center mb-3">
                      <Lock className="h-6 w-6 text-white" />
                    </div>
                    <h2 className="text-lg font-bold text-white">Dev Access</h2>
                    <p className="text-xs text-zinc-500 mt-1">
                      Enter the dev password to access system controls
                    </p>
                  </div>
                  <form onSubmit={handleAuth} className="space-y-3">
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Dev password"
                      className="bg-zinc-950 border-zinc-800 text-white"
                      autoFocus
                    />
                    {error && (
                      <p className="text-xs text-rose-500">{error}</p>
                    )}
                    <Button type="submit" className="w-full bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white">
                      Unlock
                    </Button>
                  </form>
                  <p className="text-[10px] text-zinc-600 text-center mt-4">
                    Press Esc to close
                  </p>
                </CardContent>
              </Card>
            </motion.div>
          ) : !stats ? (
            <div className="min-h-[60vh] flex items-center justify-center">
              <RefreshCw className="h-8 w-8 animate-spin text-zinc-600" />
            </div>
          ) : (
            /* Dashboard content */
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-4 pb-12"
            >
              {/* System health */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard icon={Database} label="Database" value={stats.system.databaseUrl} color="text-emerald-500" />
                <StatCard icon={Lock} label="Auth Secret" value={stats.system.authSecret} color="text-emerald-500" />
                <StatCard icon={Server} label="Environment" value={stats.system.nodeEnv} color="text-blue-500" />
                <StatCard icon={Activity} label="Server Time" value={new Date(stats.system.timestamp).toLocaleTimeString()} color="text-violet-500" />
              </div>

              {/* Key metrics */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <MetricCard icon={TrendingUp} label="Total Revenue" value={formatNGNCompact(stats.sales.totalRevenue)} sub={`${formatNumber(stats.sales.total)} sales`} color="text-emerald-500" />
                <MetricCard icon={Package} label="Stock Value (Cost)" value={formatNGNCompact(stats.stock.valueAtCost)} sub={`${formatNumber(stats.stock.totalItems)} items`} color="text-purple-500" />
                <MetricCard icon={Package} label="Stock Value (Retail)" value={formatNGNCompact(stats.stock.valueAtRetail)} sub="potential revenue" color="text-blue-500" />
                <MetricCard icon={AlertTriangle} label="Low Stock Items" value={formatNumber(stats.stock.lowStockCount)} sub={stats.stock.lowStockCount > 0 ? 'needs attention' : 'all good'} color={stats.stock.lowStockCount > 0 ? 'text-amber-500' : 'text-emerald-500'} />
              </div>

              {/* Database tables */}
              <Card className="bg-zinc-900 border-zinc-800">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-white flex items-center gap-2">
                    <Database className="h-4 w-4 text-violet-500" />
                    Database Tables
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {Object.entries(stats.database).map(([key, count]) => (
                      <div key={key} className="rounded-lg bg-zinc-950 border border-zinc-800 p-3">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                          {tableLabels[key] || key}
                        </div>
                        <div className="text-xl font-bold text-white mt-1">
                          {formatNumber(count)}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <div className="grid md:grid-cols-2 gap-4">
                {/* Payment mode breakdown */}
                <Card className="bg-zinc-900 border-zinc-800">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm text-white flex items-center gap-2">
                      <Zap className="h-4 w-4 text-amber-500" />
                      Payment Modes
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {stats.paymentBreakdown.map((p) => (
                      <div key={p.mode} className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[10px] bg-zinc-800 border-zinc-700 text-zinc-300">
                            {p.mode.replace(/_/g, ' ')}
                          </Badge>
                          <span className="text-zinc-500 text-xs">{p.count} sales</span>
                        </div>
                        <span className="text-white font-medium">{formatNGNCompact(p.total)}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {/* Recent sales */}
                <Card className="bg-zinc-900 border-zinc-800">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm text-white flex items-center gap-2">
                      <ShoppingCart className="h-4 w-4 text-blue-500" />
                      Recent Sales
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {stats.recentSales.map((s) => (
                      <div key={s.id} className="flex items-center justify-between text-sm">
                        <div>
                          <div className="text-white font-mono text-xs">{s.invoiceNumber}</div>
                          <div className="text-zinc-500 text-[10px]">{formatDateTime(s.createdAt)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-white font-medium text-xs">{formatNGN(s.total)}</div>
                          <div className="text-zinc-500 text-[10px]">{s.paymentMode.replace(/_/g, ' ')}</div>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>

              {/* Users */}
              <Card className="bg-zinc-900 border-zinc-800">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm text-white flex items-center gap-2">
                    <Users className="h-4 w-4 text-pink-500" />
                    System Users ({stats.users.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-1">
                    {stats.users.map((u) => (
                      <div key={u.id} className="flex items-center justify-between py-2 border-b border-zinc-800 last:border-0">
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center text-white text-xs font-bold">
                            {u.username.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="text-sm text-white font-medium">{u.username}</div>
                            <div className="text-[10px] text-zinc-500">{u.email}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[9px] bg-zinc-800 border-zinc-700 text-zinc-300">
                            {u.role.replace(/_/g, ' ')}
                          </Badge>
                          {u.forcePasswordChange && (
                            <Badge variant="outline" className="text-[9px] bg-amber-500/10 border-amber-500/30 text-amber-500">
                              Reset
                            </Badge>
                          )}
                          <Badge variant="outline" className={`text-[9px] ${
                            u.status === 'ACTIVE'
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                              : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                          }`}>
                            {u.status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Separator className="bg-zinc-800" />

              <div className="text-center text-[10px] text-zinc-600">
                Dev Dashboard · Data synced from Supabase · Press Esc or Ctrl+Alt+G to close
              </div>
            </motion.div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  )
}

function StatCard({ icon: Icon, label, value, color }: {
  icon: React.ComponentType<{ className?: string }>
  label: string; value: string; color: string
}) {
  return (
    <Card className="bg-zinc-900 border-zinc-800">
      <CardContent className="p-3">
        <div className="flex items-center gap-2">
          <Icon className={`h-3.5 w-3.5 ${color}`} />
          <span className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</span>
        </div>
        <div className="text-sm font-bold text-white mt-1.5">{value}</div>
      </CardContent>
    </Card>
  )
}

function MetricCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ComponentType<{ className?: string }>
  label: string; value: string; sub: string; color: string
}) {
  return (
    <Card className="bg-zinc-900 border-zinc-800">
      <CardContent className="p-4">
        <div className={`inline-flex rounded-lg bg-zinc-950 p-2 ${color} mb-2`}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="text-xl font-bold text-white">{value}</div>
        <div className="text-xs text-zinc-500 mt-0.5">{label}</div>
        <div className="text-[10px] text-zinc-600 mt-0.5">{sub}</div>
      </CardContent>
    </Card>
  )
}