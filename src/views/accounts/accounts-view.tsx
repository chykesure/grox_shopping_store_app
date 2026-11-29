// Grox Supermarket — Accounts (ERP) view
// 3 tabs: Chart of Accounts | Journal Entries | Trial Balance
'use client'

import * as React from 'react'
import { toast } from 'sonner'
import {
  Wallet, Plus, Search, Edit3, Trash2, BookOpen, Scale, Loader2, AlertCircle,
  TrendingUp, TrendingDown, FileText, RefreshCw, Save, X, CheckCircle2,
  ArrowRight, Calculator,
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
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatDateTime, PERMISSIONS, hasPermission,
} from '@/lib/constants'

// ============================================================
// Types
// ============================================================
interface Account {
  id: string
  code: string
  name: string
  type: string
  subtype: string | null
  openingBalance: number
  currentBalance: number
  isActive: boolean
  isSystem: boolean
  description: string | null
  createdAt: string
  updatedAt: string
}

interface JournalLine {
  accountId: string
  accountCode?: string
  accountName?: string
  accountType?: string
  debit: number
  credit: number
  description?: string | null
}

interface JournalEntry {
  id: string
  entryNumber: string
  reference: string | null
  description: string | null
  totalDebit: number
  totalCredit: number
  status: string
  lines: JournalLine[]
  postedById: string | null
  postedByName: string | null
  createdAt: string
  updatedAt: string
}

interface TrialBalanceGroup {
  type: string
  accounts: Array<{ id: string; code: string; name: string; debit: number; credit: number }>
  subtotalDebit: number
  subtotalCredit: number
}

interface TrialBalance {
  groups: TrialBalanceGroup[]
  totalDebit: number
  totalCredit: number
  balanced: boolean
  accountingEquation: {
    assets: number
    liabilities: number
    equity: number
    balanced: boolean
  }
}

const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] as const
type AccountType = typeof ACCOUNT_TYPES[number]

const TYPE_META: Record<AccountType, { label: string; color: string; bg: string }> = {
  ASSET: { label: 'Asset', color: 'text-emerald-500', bg: 'bg-emerald-500/15' },
  LIABILITY: { label: 'Liability', color: 'text-rose-500', bg: 'bg-rose-500/15' },
  EQUITY: { label: 'Equity', color: 'text-violet-500', bg: 'bg-violet-500/15' },
  REVENUE: { label: 'Revenue', color: 'text-amber-500', bg: 'bg-amber-500/15' },
  EXPENSE: { label: 'Expense', color: 'text-orange-500', bg: 'bg-orange-500/15' },
}

// ============================================================
// Main view
// ============================================================
export function AccountsView() {
  const {user, permissions } = useAuth()
  const canAccess = hasPermission(user?.role || 'CASHIER', PERMISSIONS.ERP_ACCOUNTS, permissions)
  const [tab, setTab] = React.useState('chart')

  if (!canAccess) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don&apos;t have permission to access the Accounts module.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Hero header */}
      <Card className="relative overflow-hidden border-0">
        <div className="absolute inset-0 bg-gradient-to-br from-orange-500 via-orange-600 to-rose-700" />
        <div className="absolute inset-0 opacity-15" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, white 0%, transparent 45%), radial-gradient(circle at 80% 60%, white 0%, transparent 40%)' }} />
        <CardContent className="relative p-6 text-white">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 backdrop-blur">
                <Wallet className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-2xl font-bold tracking-tight drop-shadow">Accounts</h2>
                <p className="text-xs text-white/80 mt-0.5">
                  Double-entry bookkeeping · Chart of accounts · Trial balance
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="chart"><BookOpen className="h-3.5 w-3.5" /> Chart of Accounts</TabsTrigger>
          <TabsTrigger value="journal"><FileText className="h-3.5 w-3.5" /> Journal Entries</TabsTrigger>
          <TabsTrigger value="trial"><Scale className="h-3.5 w-3.5" /> Trial Balance</TabsTrigger>
        </TabsList>

        <TabsContent value="chart">
          <ChartTab />
        </TabsContent>
        <TabsContent value="journal">
          <JournalTab />
        </TabsContent>
        <TabsContent value="trial">
          <TrialBalanceTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ============================================================
// Tab 1: Chart of Accounts — CRUD
// ============================================================
function ChartTab() {
  const [accounts, setAccounts] = React.useState<Account[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [typeFilter, setTypeFilter] = React.useState<string>('all')
  const [editing, setEditing] = React.useState<Account | null>(null)
  const [showForm, setShowForm] = React.useState(false)
  const [deleteId, setDeleteId] = React.useState<string | null>(null)

  const fetchAccounts = React.useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {}
      if (search) params.search = search
      if (typeFilter !== 'all') params.type = typeFilter
      const data = await api.get<Account[]>('/api/accounts', { query: params })
      setAccounts(data)
    } catch {
      // toast handled by fetcher
    } finally {
      setLoading(false)
    }
  }, [search, typeFilter])

  React.useEffect(() => { fetchAccounts() }, [fetchAccounts])

  // KPIs
  const counts = React.useMemo(() => {
    const byType: Record<string, number> = {}
    let totalBalance = 0
    for (const a of accounts) {
      byType[a.type] = (byType[a.type] || 0) + 1
      totalBalance += Math.abs(a.currentBalance)
    }
    return { byType, totalBalance, total: accounts.length }
  }, [accounts])

  return (
    <div className="space-y-4">
      {/* KPI cards */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-6">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <BookOpen className="h-4 w-4 text-orange-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Accounts</div>
            </div>
            <div className="text-lg font-bold">{counts.total}</div>
          </CardContent>
        </Card>
        {ACCOUNT_TYPES.map(t => (
          <Card key={t} className="card-accent-top">
            <CardContent className="p-3.5">
              <div className="flex items-center gap-2 mb-1.5">
                <div className={`h-2 w-2 rounded-full ${TYPE_META[t].bg}`} />
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{TYPE_META[t].label}</div>
              </div>
              <div className="text-lg font-bold">{counts.byType[t] || 0}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Chart of Accounts</CardTitle>
              <CardDescription className="text-xs mt-0.5">All ledger accounts with current balances</CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search code/name…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 h-9 w-48"
                />
              </div>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="h-9 w-40">
                  <SelectValue placeholder="Filter type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {ACCOUNT_TYPES.map(t => (
                    <SelectItem key={t} value={t}>{TYPE_META[t].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={fetchAccounts} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              <Button size="sm" onClick={() => { setEditing(null); setShowForm(true) }}>
                <Plus className="h-3.5 w-3.5" /> New Account
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">
              {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-10" />)}
            </div>
          ) : accounts.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No accounts found. Create one to get started.
            </div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider w-24">Code</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Name</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider w-32">Type</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider w-36">Current Bal.</TableHead>
                    <TableHead className="text-center text-[11px] uppercase tracking-wider w-20">Status</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider w-24">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {accounts.map(a => {
                    const meta = TYPE_META[a.type as AccountType] || TYPE_META.ASSET
                    return (
                      <TableRow key={a.id} className={a.isSystem ? 'bg-muted/30' : ''}>
                        <TableCell className="font-mono text-xs font-semibold">{a.code}</TableCell>
                        <TableCell>
                          <div className="text-sm font-medium">{a.name}</div>
                          {a.subtype && <div className="text-[10px] text-muted-foreground">{a.subtype}</div>}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${meta.color} ${meta.bg} border-current/30`}>
                            {meta.label}
                          </Badge>
                          {a.isSystem && <span className="ml-1 text-[10px] text-muted-foreground">SYS</span>}
                        </TableCell>
                        <TableCell className={`text-right text-sm font-semibold ${a.currentBalance >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {formatNGN(a.currentBalance)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant={a.isActive ? 'default' : 'secondary'} className="text-[10px]">
                            {a.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost" size="icon" className="h-7 w-7"
                              disabled={a.isSystem}
                              onClick={() => { setEditing(a); setShowForm(true) }}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost" size="icon" className="h-7 w-7 text-destructive"
                              disabled={a.isSystem}
                              onClick={() => setDeleteId(a.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AccountFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        editing={editing}
        onSaved={() => { setShowForm(false); fetchAccounts() }}
      />

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this account?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the account from the chart of accounts. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                if (!deleteId) return
                try {
                  await api.delete(`/api/accounts/${deleteId}`)
                  toast.success('Account deleted')
                  setDeleteId(null)
                  fetchAccounts()
                } catch { /* toast handled */ }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// Account create/edit dialog
function AccountFormDialog({
  open, onOpenChange, editing, onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  editing: Account | null
  onSaved: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [form, setForm] = React.useState({
    code: '', name: '', type: 'ASSET' as AccountType, subtype: '',
    openingBalance: '0', description: '',
  })

  React.useEffect(() => {
    if (open) {
      if (editing) {
        setForm({
          code: editing.code,
          name: editing.name,
          type: editing.type as AccountType,
          subtype: editing.subtype || '',
          openingBalance: String(editing.openingBalance),
          description: editing.description || '',
        })
      } else {
        setForm({ code: '', name: '', type: 'ASSET', subtype: '', openingBalance: '0', description: '' })
      }
    }
  }, [open, editing])

  async function save() {
    if (!form.code.trim() || !form.name.trim()) {
      toast.error('Code and name are required')
      return
    }
    setSaving(true)
    try {
      const payload = {
        code: form.code.trim(),
        name: form.name.trim(),
        type: form.type,
        subtype: form.subtype.trim() || null,
        openingBalance: parseFloat(form.openingBalance) || 0,
        description: form.description.trim() || null,
      }
      if (editing) {
        await api.put(`/api/accounts/${editing.id}`, payload)
        toast.success('Account updated')
      } else {
        await api.post('/api/accounts', payload)
        toast.success('Account created')
      }
      onSaved()
    } catch {
      /* toast handled */
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Account' : 'New Account'}</DialogTitle>
          <DialogDescription>
            {editing ? 'Update account details' : 'Add a new account to your chart of accounts'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Code *</Label>
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="1000" className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Type *</Label>
              <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as AccountType })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ACCOUNT_TYPES.map(t => <SelectItem key={t} value={t}>{TYPE_META[t].label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs">Name *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Cash Account" className="mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Subtype</Label>
              <Input value={form.subtype} onChange={(e) => setForm({ ...form, subtype: e.target.value })}
                placeholder="Current Asset" className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Opening Balance</Label>
              <Input type="number" step="0.01" value={form.openingBalance}
                onChange={(e) => setForm({ ...form, openingBalance: e.target.value })}
                className="mt-1" />
            </div>
          </div>
          <div>
            <Label className="text-xs">Description</Label>
            <Textarea value={form.description} rows={2}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional notes…" className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {editing ? 'Save Changes' : 'Create Account'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================
// Tab 2: Journal Entries — double-entry with balance check
// ============================================================
interface DraftLine { accountId: string; debit: string; credit: string; description: string }

function JournalTab() {
  const [entries, setEntries] = React.useState<JournalEntry[]>([])
  const [accounts, setAccounts] = React.useState<Account[]>([])
  const [loading, setLoading] = React.useState(true)
  const [showForm, setShowForm] = React.useState(false)
  const [viewEntry, setViewEntry] = React.useState<JournalEntry | null>(null)

  const fetchEntries = React.useCallback(async () => {
    setLoading(true)
    try {
      const [e, a] = await Promise.all([
        api.get<JournalEntry[]>('/api/accounts/journal'),
        api.get<Account[]>('/api/accounts'),
      ])
      setEntries(e)
      setAccounts(a)
    } catch {
      /* toast */
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => { fetchEntries() }, [fetchEntries])

  const totalDebits = entries.reduce((s, e) => s + e.totalDebit, 0)
  const totalCredits = entries.reduce((s, e) => s + e.totalCredit, 0)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <FileText className="h-4 w-4 text-orange-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Journal Entries</div>
            </div>
            <div className="text-lg font-bold">{entries.length}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingUp className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Debits</div>
            </div>
            <div className="text-lg font-bold text-emerald-500">{formatNGN(totalDebits)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingDown className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Credits</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{formatNGN(totalCredits)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Scale className="h-4 w-4 text-violet-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Balanced</div>
            </div>
            <div className="text-lg font-bold text-violet-500">
              {Math.abs(totalDebits - totalCredits) < 0.01 ? 'Yes' : 'No'}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Journal Entries</CardTitle>
              <CardDescription className="text-xs mt-0.5">Double-entry postings with balance validation</CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="icon" onClick={fetchEntries} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              <Button size="sm" onClick={() => setShowForm(true)}>
                <Plus className="h-3.5 w-3.5" /> New Entry
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">
              {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}
            </div>
          ) : entries.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No journal entries yet. Post your first double-entry.
            </div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider w-40">Entry #</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Description</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider w-32">Debit</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider w-32">Credit</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider w-32">Posted By</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider w-32">Date</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider w-16"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map(e => (
                    <TableRow key={e.id}>
                      <TableCell className="font-mono text-xs font-semibold">{e.entryNumber}</TableCell>
                      <TableCell>
                        <div className="text-sm">{e.description || e.reference || <span className="text-muted-foreground italic">No description</span>}</div>
                        {e.reference && <div className="text-[10px] text-muted-foreground">Ref: {e.reference}</div>}
                      </TableCell>
                      <TableCell className="text-right text-sm font-semibold text-emerald-500">{formatNGN(e.totalDebit)}</TableCell>
                      <TableCell className="text-right text-sm font-semibold text-rose-500">{formatNGN(e.totalCredit)}</TableCell>
                      <TableCell className="text-xs">{e.postedByName || '-'}</TableCell>
                      <TableCell className="text-xs">{formatDateTime(e.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setViewEntry(e)}>
                          <Search className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <JournalFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        accounts={accounts}
        onSaved={() => { setShowForm(false); fetchEntries() }}
      />

      <Dialog open={!!viewEntry} onOpenChange={(o) => !o && setViewEntry(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Journal Entry — {viewEntry?.entryNumber}</DialogTitle>
            <DialogDescription>{viewEntry?.description || 'No description'}</DialogDescription>
          </DialogHeader>
          {viewEntry && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><span className="text-muted-foreground">Reference:</span> {viewEntry.reference || '-'}</div>
                <div><span className="text-muted-foreground">Posted by:</span> {viewEntry.postedByName || '-'}</div>
                <div><span className="text-muted-foreground">Date:</span> {formatDateTime(viewEntry.createdAt)}</div>
                <div><span className="text-muted-foreground">Status:</span> {viewEntry.status}</div>
              </div>
              <div className="rounded-lg border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Account</TableHead>
                      <TableHead className="text-right text-xs">Debit</TableHead>
                      <TableHead className="text-right text-xs">Credit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {viewEntry.lines.map((l, i) => (
                      <TableRow key={i}>
                        <TableCell>
                          <div className="text-xs font-mono">{l.accountCode}</div>
                          <div className="text-xs text-muted-foreground">{l.accountName}</div>
                        </TableCell>
                        <TableCell className="text-right text-xs font-semibold text-emerald-500">
                          {l.debit > 0 ? formatNGN(l.debit) : '-'}
                        </TableCell>
                        <TableCell className="text-right text-xs font-semibold text-rose-500">
                          {l.credit > 0 ? formatNGN(l.credit) : '-'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="text-xs font-bold">Total</TableCell>
                      <TableCell className="text-right text-xs font-bold text-emerald-500">{formatNGN(viewEntry.totalDebit)}</TableCell>
                      <TableCell className="text-right text-xs font-bold text-rose-500">{formatNGN(viewEntry.totalCredit)}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewEntry(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function JournalFormDialog({
  open, onOpenChange, accounts, onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  accounts: Account[]
  onSaved: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [reference, setReference] = React.useState('')
  const [description, setDescription] = React.useState('')
  const [lines, setLines] = React.useState<DraftLine[]>([
    { accountId: '', debit: '', credit: '', description: '' },
    { accountId: '', debit: '', credit: '', description: '' },
  ])

  React.useEffect(() => {
    if (open) {
      setReference('')
      setDescription('')
      setLines([
        { accountId: '', debit: '', credit: '', description: '' },
        { accountId: '', debit: '', credit: '', description: '' },
      ])
    }
  }, [open])

  const totalDebit = lines.reduce((s, l) => s + (parseFloat(l.debit) || 0), 0)
  const totalCredit = lines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0)
  const diff = totalDebit - totalCredit
  const balanced = Math.abs(diff) < 0.01 && totalDebit > 0

  function addLine() {
    setLines([...lines, { accountId: '', debit: '', credit: '', description: '' }])
  }
  function removeLine(i: number) {
    if (lines.length <= 2) return
    setLines(lines.filter((_, idx) => idx !== i))
  }
  function updateLine(i: number, patch: Partial<DraftLine>) {
    setLines(lines.map((l, idx) => idx === i ? { ...l, ...patch } : l))
  }

  async function save() {
    if (!balanced) {
      toast.error('Debits and credits must balance before posting')
      return
    }
    if (lines.some(l => !l.accountId)) {
      toast.error('Every line needs an account selected')
      return
    }
    setSaving(true)
    try {
      await api.post('/api/accounts/journal', {
        reference: reference.trim() || null,
        description: description.trim() || null,
        lines: lines.map(l => ({
          accountId: l.accountId,
          debit: parseFloat(l.debit) || 0,
          credit: parseFloat(l.credit) || 0,
          description: l.description.trim() || null,
        })),
      })
      toast.success('Journal entry posted')
      onSaved()
    } catch {
      /* toast */
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>New Journal Entry</DialogTitle>
          <DialogDescription>Double-entry posting — debits must equal credits</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Reference</Label>
              <Input value={reference} onChange={(e) => setReference(e.target.value)}
                placeholder="INV-001 / Receipt #…" className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Description</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder="Monthly depreciation…" className="mt-1" />
            </div>
          </div>

          <div className="rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Account</TableHead>
                  <TableHead className="text-right text-xs w-28">Debit</TableHead>
                  <TableHead className="text-right text-xs w-28">Credit</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Select value={l.accountId} onValueChange={(v) => updateLine(i, { accountId: v })}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Select account…" />
                        </SelectTrigger>
                        <SelectContent>
                          {accounts.map(a => (
                            <SelectItem key={a.id} value={a.id}>
                              <span className="font-mono">{a.code}</span> · {a.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Input type="number" step="0.01" value={l.debit}
                        onChange={(e) => updateLine(i, { debit: e.target.value, credit: e.target.value ? '' : l.credit })}
                        className="h-8 text-right text-xs" placeholder="0.00" />
                    </TableCell>
                    <TableCell>
                      <Input type="number" step="0.01" value={l.credit}
                        onChange={(e) => updateLine(i, { credit: e.target.value, debit: e.target.value ? '' : l.debit })}
                        className="h-8 text-right text-xs" placeholder="0.00" />
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive"
                        disabled={lines.length <= 2} onClick={() => removeLine(i)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="text-xs font-bold">Totals</TableCell>
                  <TableCell className={`text-right text-xs font-bold ${totalDebit > 0 ? 'text-emerald-500' : ''}`}>{formatNGN(totalDebit)}</TableCell>
                  <TableCell className={`text-right text-xs font-bold ${totalCredit > 0 ? 'text-rose-500' : ''}`}>{formatNGN(totalCredit)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </div>

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Button variant="outline" size="sm" onClick={addLine}>
              <Plus className="h-3.5 w-3.5" /> Add Line
            </Button>
            <div className="flex items-center gap-2">
              {balanced ? (
                <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                  <CheckCircle2 className="h-3 w-3" /> Balanced
                </Badge>
              ) : (
                <Badge variant="destructive" className="gap-1">
                  <AlertCircle className="h-3 w-3" />
                  Out of balance by {formatNGN(Math.abs(diff))}
                </Badge>
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving || !balanced}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Post Entry
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================
// Tab 3: Trial Balance
// ============================================================
function TrialBalanceTab() {
  const [data, setData] = React.useState<TrialBalance | null>(null)
  const [loading, setLoading] = React.useState(true)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const d = await api.get<TrialBalance>('/api/accounts/trial-balance')
      setData(d)
    } catch {
      /* toast */
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    )
  }
  if (!data) return null

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingUp className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Debits</div>
            </div>
            <div className="text-lg font-bold text-emerald-500">{formatNGN(data.totalDebit)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingDown className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Credits</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{formatNGN(data.totalCredit)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Scale className="h-4 w-4 text-violet-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Trial Balanced</div>
            </div>
            <div className={`text-lg font-bold ${data.balanced ? 'text-emerald-500' : 'text-rose-500'}`}>
              {data.balanced ? 'YES' : 'NO'}
            </div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Calculator className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Acct. Equation</div>
            </div>
            <div className={`text-lg font-bold ${data.accountingEquation.balanced ? 'text-emerald-500' : 'text-rose-500'}`}>
              {data.accountingEquation.balanced ? 'Balanced' : 'Off'}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Trial balance table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Trial Balance</CardTitle>
              <CardDescription className="text-xs mt-0.5">
                All accounts grouped by type with debit/credit balances
              </CardDescription>
            </div>
            <Button variant="outline" size="icon" onClick={fetch} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[600px] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow className="sticky top-0 bg-card z-10">
                  <TableHead className="text-[11px] uppercase tracking-wider w-24">Code</TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider">Account</TableHead>
                  <TableHead className="text-right text-[11px] uppercase tracking-wider w-36">Debit</TableHead>
                  <TableHead className="text-right text-[11px] uppercase tracking-wider w-36">Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.groups.map(g => {
                  const meta = TYPE_META[g.type as AccountType] || TYPE_META.ASSET
                  if (g.accounts.length === 0) return null
                  return (
                    <React.Fragment key={g.type}>
                      <TableRow className="bg-muted/40">
                        <TableCell colSpan={4} className="text-xs font-bold uppercase tracking-wider">
                          <div className="flex items-center gap-2">
                            <span className={`h-2 w-2 rounded-full ${meta.bg}`} />
                            {meta.label}
                          </div>
                        </TableCell>
                      </TableRow>
                      {g.accounts.map(a => (
                        <TableRow key={a.id}>
                          <TableCell className="font-mono text-xs">{a.code}</TableCell>
                          <TableCell className="text-sm">{a.name}</TableCell>
                          <TableCell className="text-right text-xs font-semibold text-emerald-500">
                            {a.debit > 0 ? formatNGN(a.debit) : '-'}
                          </TableCell>
                          <TableCell className="text-right text-xs font-semibold text-rose-500">
                            {a.credit > 0 ? formatNGN(a.credit) : '-'}
                          </TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="bg-muted/20 border-t-2">
                        <TableCell colSpan={2} className="text-xs font-semibold text-right">Subtotal</TableCell>
                        <TableCell className="text-right text-xs font-bold text-emerald-500">{formatNGN(g.subtotalDebit)}</TableCell>
                        <TableCell className="text-right text-xs font-bold text-rose-500">{formatNGN(g.subtotalCredit)}</TableCell>
                      </TableRow>
                    </React.Fragment>
                  )
                })}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2} className="text-sm font-bold">GRAND TOTAL</TableCell>
                  <TableCell className="text-right text-sm font-bold text-emerald-500">{formatNGN(data.totalDebit)}</TableCell>
                  <TableCell className="text-right text-sm font-bold text-rose-500">{formatNGN(data.totalCredit)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Accounting equation card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Calculator className="h-4 w-4 text-amber-500" /> Accounting Equation
          </CardTitle>
          <CardDescription className="text-xs">Assets = Liabilities + Equity</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Assets</div>
              <div className="text-lg font-bold text-emerald-500">{formatNGN(data.accountingEquation.assets)}</div>
            </div>
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-3">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Liabilities</div>
              <div className="text-lg font-bold text-rose-500">{formatNGN(data.accountingEquation.liabilities)}</div>
            </div>
            <div className="rounded-lg bg-violet-500/10 border border-violet-500/20 p-3">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Equity</div>
              <div className="text-lg font-bold text-violet-500">{formatNGN(data.accountingEquation.equity)}</div>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-center gap-2 text-sm">
            <span className="font-semibold text-emerald-500">{formatNGN(data.accountingEquation.assets)}</span>
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
            <span className="font-semibold text-rose-500">{formatNGN(data.accountingEquation.liabilities)}</span>
            <span className="text-muted-foreground">+</span>
            <span className="font-semibold text-violet-500">{formatNGN(data.accountingEquation.equity)}</span>
            {data.accountingEquation.balanced ? (
              <Badge className="ml-2 bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
                <CheckCircle2 className="h-3 w-3" /> Balanced
              </Badge>
            ) : (
              <Badge variant="destructive" className="ml-2">
                <AlertCircle className="h-3 w-3" /> Off by {formatNGN(Math.abs(data.accountingEquation.assets - (data.accountingEquation.liabilities + data.accountingEquation.equity)))}
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
