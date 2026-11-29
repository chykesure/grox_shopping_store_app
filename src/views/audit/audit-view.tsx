// Grox Supermarket — Audit (ERP) view
// 4 tabs: Overview | Transactions | Anomalies | Sign-offs
'use client'

import * as React from 'react'
import { toast } from 'sonner'
import {
  ShieldCheck, Activity, AlertTriangle, FileCheck, Loader2, RefreshCw,
  ChevronLeft, ChevronRight, Search, AlertCircle, Scale, TrendingUp,
  TrendingDown, Banknote, Package, ShoppingCart, Undo2, FileText, UserCog,
  Clock, CheckCircle2, User, type LucideIcon,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNGNCompact, formatDateTime, formatDate, PERMISSIONS, hasPermission,
} from '@/lib/constants'

// ============================================================
// Types
// ============================================================
interface UnifiedTxn {
  id: string
  type: 'SALE' | 'PURCHASE' | 'RETURN' | 'STOCK' | 'JOURNAL' | 'PAYROLL' | 'ASSET'
  reference: string
  description: string
  amount: number
  actor: string | null
  createdAt: string
  meta: Record<string, unknown>
}

interface TxnResponse {
  transactions: UnifiedTxn[]
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
  types: string[]
}

interface Anomaly {
  id: string
  rule: string
  severity: 'LOW' | 'MEDIUM' | 'HIGH'
  title: string
  description: string
  reference?: string
  amount?: number
  actor?: string | null
  detectedAt: string
  meta?: Record<string, unknown>
}

interface AnomalyResponse {
  anomalies: Anomaly[]
  summary: {
    total: number
    byRule: Record<string, number>
    bySeverity: { HIGH: number; MEDIUM: number; LOW: number }
  }
}

interface Signoff {
  id: string
  period: string
  periodLabel: string
  periodStart: string
  periodEnd: string
  status: string
  summary: string | null
  transactionCount: number
  totalValue: number
  anomalyCount: number
  auditorId: string | null
  auditorName: string | null
  signedAt: string
  createdAt: string
}

const TYPE_META: Record<string, { icon: LucideIcon; color: string; bg: string }> = {
  SALE: { icon: ShoppingCart, color: 'text-emerald-500', bg: 'bg-emerald-500/15' },
  PURCHASE: { icon: Package, color: 'text-amber-500', bg: 'bg-amber-500/15' },
  RETURN: { icon: Undo2, color: 'text-rose-500', bg: 'bg-rose-500/15' },
  STOCK: { icon: Package, color: 'text-blue-500', bg: 'bg-blue-500/15' },
  JOURNAL: { icon: FileText, color: 'text-violet-500', bg: 'bg-violet-500/15' },
  PAYROLL: { icon: Banknote, color: 'text-orange-500', bg: 'bg-orange-500/15' },
  ASSET: { icon: UserCog, color: 'text-teal-500', bg: 'bg-teal-500/15' },
}

const RULE_META: Record<string, { color: string; bg: string; icon: LucideIcon; severity: 'LOW' | 'MEDIUM' | 'HIGH' }> = {
  ZERO_SALES: { color: 'text-amber-500', bg: 'bg-amber-500/15', icon: TrendingDown, severity: 'MEDIUM' },
  HIGH_DISCOUNT: { color: 'text-amber-500', bg: 'bg-amber-500/15', icon: AlertTriangle, severity: 'MEDIUM' },
  AFTER_HOURS: { color: 'text-blue-500', bg: 'bg-blue-500/15', icon: Clock, severity: 'LOW' },
  HIGH_RETURNS: { color: 'text-rose-500', bg: 'bg-rose-500/15', icon: Undo2, severity: 'HIGH' },
  LARGE_ADJUSTMENTS: { color: 'text-rose-500', bg: 'bg-rose-500/15', icon: AlertTriangle, severity: 'HIGH' },
  LARGE_JOURNALS: { color: 'text-rose-500', bg: 'bg-rose-500/15', icon: FileText, severity: 'HIGH' },
  HIGH_RETURN_RATE: { color: 'text-rose-500', bg: 'bg-rose-500/15', icon: User, severity: 'HIGH' },
}

const SEVERITY_BADGES: Record<string, string> = {
  HIGH: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  MEDIUM: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  LOW: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
}

// ============================================================
// Main view
// ============================================================
export function AuditView() {
  const {user, permissions } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.AUDIT_VIEW, permissions)

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don&apos;t have permission to view the audit module.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Hero header */}
      <Card className="relative overflow-hidden border-0">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-500 via-teal-600 to-teal-800" />
        <div className="absolute inset-0 opacity-15" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, white 0%, transparent 50%), radial-gradient(circle at 80% 70%, white 0%, transparent 45%)' }} />
        <CardContent className="relative p-6 text-white">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 backdrop-blur">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-2xl font-bold tracking-tight drop-shadow">Audit & Compliance</h2>
              <p className="text-xs text-white/80 mt-0.5">
                Unified transaction log · Anomaly detection · Period sign-offs
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview"><Activity className="h-3.5 w-3.5" /> Overview</TabsTrigger>
          <TabsTrigger value="transactions"><FileText className="h-3.5 w-3.5" /> Transactions</TabsTrigger>
          <TabsTrigger value="anomalies"><AlertTriangle className="h-3.5 w-3.5" /> Anomalies</TabsTrigger>
          <TabsTrigger value="signoff"><FileCheck className="h-3.5 w-3.5" /> Sign-offs</TabsTrigger>
        </TabsList>

        <TabsContent value="overview"><OverviewTab /></TabsContent>
        <TabsContent value="transactions"><TransactionsTab /></TabsContent>
        <TabsContent value="anomalies"><AnomaliesTab /></TabsContent>
        <TabsContent value="signoff"><SignoffTab /></TabsContent>
      </Tabs>
    </div>
  )
}

// ============================================================
// Tab 1: Overview — KPIs across all data
// ============================================================
function OverviewTab() {
  const [data, setData] = React.useState<TxnResponse | null>(null)
  const [anomalies, setAnomalies] = React.useState<AnomalyResponse | null>(null)
  const [signoffs, setSignoffs] = React.useState<Signoff[]>([])
  const [loading, setLoading] = React.useState(true)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const [t, a, s] = await Promise.all([
        api.get<TxnResponse>('/api/audit/transactions', { query: { pageSize: 200 } }),
        api.get<AnomalyResponse>('/api/audit/anomalies'),
        api.get<Signoff[]>('/api/audit/signoff').catch(() => [] as Signoff[]),
      ])
      setData(t)
      setAnomalies(a)
      setSignoffs(s)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  if (loading || !data || !anomalies) {
    return (
      <div className="space-y-3">
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    )
  }

  const totalValue = data.transactions.reduce((s, t) => s + t.amount, 0)
  const typeBreakdown = data.transactions.reduce((acc, t) => {
    acc[t.type] = (acc[t.type] || 0) + 1
    return acc
  }, {} as Record<string, number>)

  return (
    <div className="space-y-4">
      {/* KPI cards */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Activity className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Txns</div>
            </div>
            <div className="text-lg font-bold">{data.pagination.total}</div>
            <div className="text-[10px] text-muted-foreground/70">{data.pagination.totalPages} pages</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingUp className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Value</div>
            </div>
            <div className="text-lg font-bold text-amber-500">{formatNGNCompact(totalValue)}</div>
            <div className="text-[10px] text-muted-foreground/70">last 200 txns</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <AlertTriangle className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Anomalies</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{anomalies.summary.total}</div>
            <div className="text-[10px] text-muted-foreground/70">{anomalies.summary.bySeverity.HIGH} high</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <FileCheck className="h-4 w-4 text-blue-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Sign-offs</div>
            </div>
            <div className="text-lg font-bold text-blue-500">{signoffs.length}</div>
            <div className="text-[10px] text-muted-foreground/70">periods signed</div>
          </CardContent>
        </Card>
      </div>

      {/* Txn type distribution */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-500" /> Transaction Mix (recent 200)
          </CardTitle>
          <CardDescription className="text-xs">Distribution of transaction types in the latest activity window</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {Object.keys(TYPE_META).map(type => {
              const meta = TYPE_META[type]
              const Icon = meta.icon
              const count = typeBreakdown[type] || 0
              return (
                <div key={type} className={`rounded-lg p-3 ${meta.bg} border border-current/10`}>
                  <Icon className={`h-4 w-4 ${meta.color} mb-1`} />
                  <div className="text-lg font-bold">{count}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{type}</div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* Severity breakdown */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-500" /> Anomaly Severity
          </CardTitle>
          <CardDescription className="text-xs">Detected anomalies grouped by severity class</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-4">
              <div className="text-3xl font-bold text-rose-500">{anomalies.summary.bySeverity.HIGH}</div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">High Severity</div>
            </div>
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-4">
              <div className="text-3xl font-bold text-amber-500">{anomalies.summary.bySeverity.MEDIUM}</div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">Medium</div>
            </div>
            <div className="rounded-lg bg-blue-500/10 border border-blue-500/20 p-4">
              <div className="text-3xl font-bold text-blue-500">{anomalies.summary.bySeverity.LOW}</div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">Low</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Recent sign-offs */}
      {signoffs.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileCheck className="h-4 w-4 text-blue-500" /> Recent Sign-offs
            </CardTitle>
            <CardDescription className="text-xs">Period sign-offs recorded by auditors</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-72 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider">Period</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Txns</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Value</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Anomalies</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Auditor</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Signed At</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {signoffs.slice(0, 10).map(s => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="text-sm font-semibold">{s.periodLabel}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{s.period}</div>
                      </TableCell>
                      <TableCell className="text-right text-sm">{s.transactionCount}</TableCell>
                      <TableCell className="text-right text-sm font-semibold text-emerald-500">{formatNGNCompact(s.totalValue)}</TableCell>
                      <TableCell className="text-right text-sm font-semibold text-rose-500">{s.anomalyCount}</TableCell>
                      <TableCell className="text-xs">{s.auditorName || '-'}</TableCell>
                      <TableCell className="text-xs">{formatDateTime(s.signedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ============================================================
// Tab 2: Transactions — unified log with pagination
// ============================================================
function TransactionsTab() {
  const [data, setData] = React.useState<TxnResponse | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [page, setPage] = React.useState(1)
  const [type, setType] = React.useState<string>('all')
  const [search, setSearch] = React.useState('')

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string | number> = { page, pageSize: 50 }
      if (type !== 'all') params.type = type
      const d = await api.get<TxnResponse>('/api/audit/transactions', { query: params })
      setData(d)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [page, type])

  React.useEffect(() => { fetch() }, [fetch])

  const filtered = React.useMemo(() => {
    if (!data) return []
    if (!search) return data.transactions
    const q = search.toLowerCase()
    return data.transactions.filter(t =>
      t.reference.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      (t.actor || '').toLowerCase().includes(q)
    )
  }, [data, search])

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Unified Transaction Log</CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Cross-table activity — {data ? data.pagination.total : 0} records, page {page} of {data?.pagination.totalPages || 1}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search…" value={search}
                  onChange={(e) => setSearch(e.target.value)} className="pl-8 h-9 w-44" />
              </div>
              <Select value={type} onValueChange={(v) => { setType(v); setPage(1) }}>
                <SelectTrigger className="h-9 w-36"><SelectValue placeholder="Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="SALE">Sales</SelectItem>
                  <SelectItem value="PURCHASE">Purchases</SelectItem>
                  <SelectItem value="RETURN">Returns</SelectItem>
                  <SelectItem value="STOCK">Stock</SelectItem>
                  <SelectItem value="JOURNAL">Journals</SelectItem>
                  <SelectItem value="PAYROLL">Payroll</SelectItem>
                  <SelectItem value="ASSET">Assets</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={fetch} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">{[...Array(8)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">No transactions found.</div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider w-28">Type</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Reference</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Description</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider w-32">Amount</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider w-32">Actor</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider w-40">Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map(t => {
                    const meta = TYPE_META[t.type] || TYPE_META.SALE
                    const Icon = meta.icon
                    return (
                      <TableRow key={`${t.type}-${t.id}`}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className={`rounded p-1 ${meta.bg}`}><Icon className={`h-3 w-3 ${meta.color}`} /></div>
                            <span className="text-[10px] font-semibold uppercase">{t.type}</span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{t.reference}</TableCell>
                        <TableCell className="text-xs">{t.description}</TableCell>
                        <TableCell className="text-right text-xs font-semibold">
                          {t.amount > 0 ? formatNGN(t.amount) : '-'}
                        </TableCell>
                        <TableCell className="text-xs">{t.actor || '-'}</TableCell>
                        <TableCell className="text-xs">{formatDateTime(t.createdAt)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {data && data.pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </Button>
          <div className="text-xs text-muted-foreground px-3">
            Page <strong>{page}</strong> of <strong>{data.pagination.totalPages}</strong>
            {' '}({data.pagination.total} total)
          </div>
          <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(data.pagination.totalPages, p + 1))} disabled={page === data.pagination.totalPages}>
            Next <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </div>
  )
}

// ============================================================
// Tab 3: Anomalies — 7 detection rules
// ============================================================
function AnomaliesTab() {
  const [data, setData] = React.useState<AnomalyResponse | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [severityFilter, setSeverityFilter] = React.useState<string>('all')
  const [ruleFilter, setRuleFilter] = React.useState<string>('all')

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const d = await api.get<AnomalyResponse>('/api/audit/anomalies')
      setData(d)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  const filtered = React.useMemo(() => {
    if (!data) return []
    return data.anomalies.filter(a => {
      if (severityFilter !== 'all' && a.severity !== severityFilter) return false
      if (ruleFilter !== 'all' && a.rule !== ruleFilter) return false
      return true
    })
  }, [data, severityFilter, ruleFilter])

  return (
    <div className="space-y-4">
      {/* KPI cards */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <AlertTriangle className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Anomalies</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{data?.summary.total || 0}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <AlertCircle className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">High</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{data?.summary.bySeverity.HIGH || 0}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Medium</div>
            </div>
            <div className="text-lg font-bold text-amber-500">{data?.summary.bySeverity.MEDIUM || 0}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <CheckCircle2 className="h-4 w-4 text-blue-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Low</div>
            </div>
            <div className="text-lg font-bold text-blue-500">{data?.summary.bySeverity.LOW || 0}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Detected Anomalies</CardTitle>
              <CardDescription className="text-xs mt-0.5">7 detection rules covering all transaction classes</CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Select value={severityFilter} onValueChange={setSeverityFilter}>
                <SelectTrigger className="h-9 w-32"><SelectValue placeholder="Severity" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Severity</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="MEDIUM">Medium</SelectItem>
                  <SelectItem value="LOW">Low</SelectItem>
                </SelectContent>
              </Select>
              <Select value={ruleFilter} onValueChange={setRuleFilter}>
                <SelectTrigger className="h-9 w-48"><SelectValue placeholder="Rule" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Rules</SelectItem>
                  <SelectItem value="ZERO_SALES">Zero Sales Days</SelectItem>
                  <SelectItem value="HIGH_DISCOUNT">High Discounts</SelectItem>
                  <SelectItem value="AFTER_HOURS">After-Hours Activity</SelectItem>
                  <SelectItem value="HIGH_RETURNS">High Returns</SelectItem>
                  <SelectItem value="LARGE_ADJUSTMENTS">Large Adjustments</SelectItem>
                  <SelectItem value="LARGE_JOURNALS">Large Journals</SelectItem>
                  <SelectItem value="HIGH_RETURN_RATE">High Return Rate</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={fetch} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              No anomalies detected matching your filters.
            </div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider w-28">Rule</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider w-20">Severity</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Description</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider w-28">Amount</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider w-32">Actor</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider w-36">Detected</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map(a => {
                    const ruleMeta = RULE_META[a.rule]
                    const Icon = ruleMeta?.icon || AlertTriangle
                    return (
                      <TableRow key={a.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className={`rounded p-1 ${ruleMeta?.bg || 'bg-muted'}`}>
                              <Icon className={`h-3 w-3 ${ruleMeta?.color || 'text-muted-foreground'}`} />
                            </div>
                            <span className="text-[10px] font-mono font-semibold">{a.rule}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${SEVERITY_BADGES[a.severity] || ''}`}>
                            {a.severity}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium">{a.title}</div>
                          <div className="text-[10px] text-muted-foreground">{a.description}</div>
                        </TableCell>
                        <TableCell className="text-right text-xs font-semibold">
                          {a.amount && a.amount > 0 ? formatNGN(a.amount) : '-'}
                        </TableCell>
                        <TableCell className="text-xs">{a.actor || '-'}</TableCell>
                        <TableCell className="text-xs">{formatDateTime(a.detectedAt)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ============================================================
// Tab 4: Sign-offs
// ============================================================
function SignoffTab() {
  const {user, permissions } = useAuth()
  const canSignoff = hasPermission(user?.role || 'CASHIER', PERMISSIONS.AUDIT_SIGNOFF, permissions)
  const [signoffs, setSignoffs] = React.useState<Signoff[]>([])
  const [loading, setLoading] = React.useState(true)
  const [showForm, setShowForm] = React.useState(false)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const d = await api.get<Signoff[]>('/api/audit/signoff')
      setSignoffs(d)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <FileCheck className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Sign-offs</div>
            </div>
            <div className="text-lg font-bold">{signoffs.length}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Activity className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Last Period</div>
            </div>
            <div className="text-lg font-bold text-amber-500">{signoffs[0]?.periodLabel || '-'}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingUp className="h-4 w-4 text-blue-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Txns Signed</div>
            </div>
            <div className="text-lg font-bold text-blue-500">
              {signoffs.reduce((s, x) => s + x.transactionCount, 0)}
            </div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Scale className="h-4 w-4 text-violet-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Value Signed</div>
            </div>
            <div className="text-lg font-bold text-violet-500">
              {formatNGNCompact(signoffs.reduce((s, x) => s + x.totalValue, 0))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Period Sign-offs</CardTitle>
              <CardDescription className="text-xs mt-0.5">Audit periods signed off with summary metrics</CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="icon" onClick={fetch} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              {canSignoff && (
                <Button size="sm" onClick={() => setShowForm(true)}>
                  <FileCheck className="h-3.5 w-3.5" /> Sign off Period
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : signoffs.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No periods have been signed off yet.
              {canSignoff && ' Use the "Sign off Period" button to record a sign-off.'}
            </div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider">Period</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Txns</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Total Value</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Anomalies</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Auditor</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Signed At</TableHead>
                    <TableHead className="text-center text-[11px] uppercase tracking-wider">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {signoffs.map(s => (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="text-sm font-semibold">{s.periodLabel}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">
                          {formatDate(s.periodStart)} → {formatDate(s.periodEnd)}
                        </div>
                        {s.summary && <div className="text-[10px] text-muted-foreground truncate max-w-xs mt-0.5">{s.summary}</div>}
                      </TableCell>
                      <TableCell className="text-right text-sm">{s.transactionCount}</TableCell>
                      <TableCell className="text-right text-sm font-semibold text-emerald-500">{formatNGN(s.totalValue)}</TableCell>
                      <TableCell className="text-right text-sm font-semibold text-rose-500">{s.anomalyCount}</TableCell>
                      <TableCell className="text-xs">{s.auditorName || '-'}</TableCell>
                      <TableCell className="text-xs">{formatDateTime(s.signedAt)}</TableCell>
                      <TableCell className="text-center">
                        <Badge className="text-[10px] bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                          <CheckCircle2 className="h-3 w-3" /> {s.status.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <SignoffFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        onSaved={() => { setShowForm(false); fetch() }}
      />
    </div>
  )
}

function SignoffFormDialog({
  open, onOpenChange, onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onSaved: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [form, setForm] = React.useState({
    period: '', periodLabel: '', summary: '',
  })

  React.useEffect(() => {
    if (open) {
      const now = new Date()
      const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
      const periodLabel = now.toLocaleDateString('en-NG', { month: 'long', year: 'numeric' })
      setForm({ period, periodLabel, summary: '' })
    }
  }, [open])

  async function save() {
    if (!form.period || !form.periodLabel) {
      toast.error('Period and label are required')
      return
    }
    setSaving(true)
    try {
      await api.post('/api/audit/signoff', {
        period: form.period,
        periodLabel: form.periodLabel,
        summary: form.summary.trim() || null,
      })
      toast.success('Period signed off')
      onSaved()
    } catch { /* toast */ } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sign off Audit Period</DialogTitle>
          <DialogDescription>
            Record a formal sign-off for a period. This confirms that all transactions
            for the period have been reviewed.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Period (YYYY-MM) *</Label>
              <Input type="month" value={form.period}
                onChange={(e) => setForm({ ...form, period: e.target.value })}
                className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Period Label *</Label>
              <Input value={form.periodLabel}
                onChange={(e) => setForm({ ...form, periodLabel: e.target.value })}
                className="mt-1" />
            </div>
          </div>
          <div>
            <Label className="text-xs">Summary</Label>
            <Textarea rows={3} value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              placeholder="Notes for the audit record…"
              className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileCheck className="h-3.5 w-3.5" />}
            Confirm Sign-off
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
