// Grox Supermarket — Data Management (ERP) view
// 2 tabs: Import | Backup & Clear
'use client'

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  Database, Upload, Download, Trash2, AlertTriangle, Loader2, RefreshCw,
  FileJson, FileArchive, CheckCircle2, ShieldAlert, HardDrive,
  Package, FolderTree, Truck, Users, Warehouse, ShoppingCart, Undo2,
  BookText, Wallet, Building2, UserCog, CalendarDays,
  Banknote, ClipboardCheck, Settings, type LucideIcon,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Tabs, TabsContent, TabsList, TabsTrigger,
} from '@/components/ui/tabs'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import { formatNumber, PERMISSIONS, hasPermission } from '@/lib/constants'

// ============================================================
// Types
// ============================================================
interface CollectionMeta {
  name: string
  label: string
  count: number
  group: string
}

interface ImportResult {
  collection: string
  imported: number
  skipped: number
  errors: string[]
}

interface ZipImportResult {
  totalImported: number
  totalSkipped: number
  files: Array<{ collection: string; imported: number; skipped: number; errors: string[] }>
}

const ICON_MAP: Record<string, LucideIcon> = {
  users: Users,
  roles: ShieldAlert,
  categories: FolderTree,
  products: Package,
  discounts: Wallet,
  stocks: Warehouse,
  ledgerEntries: BookText,
  sales: ShoppingCart,
  salesReturns: Undo2,
  customers: Users,
  customerLedgers: BookText,
  suppliers: Truck,
  supplierLedgers: BookText,
  purchases: ShoppingCart,
  approvals: ClipboardCheck,
  accounts: Wallet,
  journalEntries: BookText,
  departments: Building2,
  employees: UserCog,
  payrollRecords: Banknote,
  leaveRequests: CalendarDays,
  attendance: CalendarDays,
  assetCategories: FolderTree,
  assets: Building2,
  assetLogs: BookText,
  auditSignoffs: ClipboardCheck,
  counters: HardDrive,
  companies: Settings,
}

// ============================================================
// Main view
// ============================================================
export function DataView() {
  const {user, permissions } = useAuth()
  const canAccess = hasPermission(user?.role || 'CASHIER', PERMISSIONS.ERP_DATA, permissions)

  if (!canAccess) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertTriangle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don&apos;t have permission to manage application data.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Hero header */}
      <Card className="relative overflow-hidden border-0">
        <div className="absolute inset-0 bg-gradient-to-br from-slate-600 via-slate-700 to-stone-800" />
        <div className="absolute inset-0 opacity-15" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, white 0%, transparent 50%), radial-gradient(circle at 80% 70%, white 0%, transparent 45%)' }} />
        <CardContent className="relative p-6 text-white">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 backdrop-blur">
              <Database className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-2xl font-bold tracking-tight drop-shadow">Data Management</h2>
              <p className="text-xs text-white/80 mt-0.5">
                Import · Backup · Clear — full lifecycle control of your application data
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="import">
        <TabsList>
          <TabsTrigger value="import"><Upload className="h-3.5 w-3.5" /> Import</TabsTrigger>
          <TabsTrigger value="backup"><Download className="h-3.5 w-3.5" /> Backup & Clear</TabsTrigger>
        </TabsList>
        <TabsContent value="import"><ImportTab /></TabsContent>
        <TabsContent value="backup"><BackupTab /></TabsContent>
      </Tabs>
    </div>
  )
}

// ============================================================
// Tab 1: Import (dropzone + per-collection grid)
// ============================================================
type ImportStatus = 'idle' | 'previewing' | 'uploading' | 'done' | 'error'
interface ImportState {
  status: ImportStatus
  fileName?: string
  recordCount?: number
  result?: { imported: number; skipped: number; errors: string[] }
  error?: string
}

function ImportTab() {
  const [collections, setCollections] = React.useState<CollectionMeta[]>([])
  const [loading, setLoading] = React.useState(true)
  const [dragging, setDragging] = React.useState(false)
  const [uploading, setUploading] = React.useState(false)
  const [lastResult, setLastResult] = React.useState<ZipImportResult | null>(null)
  const [perCollectionState, setPerCollectionState] = React.useState<Record<string, ImportState>>({})
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const perCollectionInputRefs = React.useRef<Record<string, HTMLInputElement | null>>({})

  const fetchStatus = React.useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<{ collections: CollectionMeta[] }>('/api/data/status')
      setCollections(data.collections)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [])

  React.useEffect(() => { fetchStatus() }, [fetchStatus])

  const stats = React.useMemo(() => {
    const groups: Record<string, number> = {}
    let total = 0
    for (const c of collections) {
      groups[c.group] = (groups[c.group] || 0) + c.count
      total += c.count
    }
    return { groups, total, count: collections.length }
  }, [collections])

  async function handleZip(file: File) {
    setUploading(true)
    setLastResult(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/data/import-zip', {
        method: 'POST',
        body: formData,
        credentials: 'same-origin',
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || 'Import failed')
      setLastResult(body.data)
      toast.success(`Imported ${body.data.totalImported} records across ${body.data.files.length} files`)
      fetchStatus()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.zip')) {
      toast.error('Please drop a .zip file')
      return
    }
    handleZip(file)
  }

  function handleSingleCollectionFile(collection: string, file: File) {
    const reader = new FileReader()
    reader.onload = async (e) => {
      const text = e.target?.result as string
      let parsed: any
      try { parsed = JSON.parse(text) }
      catch {
        toast.error(`Invalid JSON in ${file.name}`)
        return
      }
      const records = Array.isArray(parsed) ? parsed : [parsed]
      setPerCollectionState(prev => ({
        ...prev,
        [collection]: { status: 'uploading', fileName: file.name, recordCount: records.length },
      }))
      try {
        const res = await api.post<ImportResult>('/api/data/import', {
          collection,
          data: records,
        })
        setPerCollectionState(prev => ({
          ...prev,
          [collection]: { status: 'done', fileName: file.name, recordCount: records.length, result: res },
        }))
        toast.success(`Imported ${res.imported} ${collection}`)
        fetchStatus()
      } catch (err) {
        setPerCollectionState(prev => ({
          ...prev,
          [collection]: { status: 'error', fileName: file.name, error: (err as Error).message },
        }))
      }
    }
    reader.readAsText(file)
  }

  const grouped = React.useMemo(() => {
    const m: Record<string, CollectionMeta[]> = {}
    for (const c of collections) {
      if (!m[c.group]) m[c.group] = []
      m[c.group].push(c)
    }
    return m
  }, [collections])

  return (
    <div className="space-y-4">
      {/* Mega dropzone */}
      <Card>
        <CardContent className="p-6">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`relative rounded-xl border-2 border-dashed transition-all p-8 text-center
              ${dragging ? 'border-slate-500 bg-slate-500/10' : 'border-border bg-muted/20 hover:bg-muted/40'}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleZip(f)
              }}
            />
            <motion.div
              animate={{ scale: dragging ? 1.05 : 1 }}
              className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-500/15 text-slate-500 mb-3"
            >
              {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <FileArchive className="h-6 w-6" />}
            </motion.div>
            <h3 className="text-lg font-semibold">
              {uploading ? 'Importing ZIP…' : dragging ? 'Drop your ZIP here' : 'Drop a ZIP to bulk-import'}
            </h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
              The ZIP should contain <code className="text-xs bg-muted px-1 py-0.5 rounded">{`<collection>.json`}</code> files
              (e.g. <code className="text-xs bg-muted px-1 py-0.5 rounded">products.json</code>, <code className="text-xs bg-muted px-1 py-0.5 rounded">users.json</code>).
              Up to 50,000 records per file.
            </p>
            <Button className="mt-4" variant="default" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Choose ZIP file
            </Button>
          </div>

          {/* Last ZIP result */}
          {lastResult && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="mt-4 pt-4 border-t border-border/40"
            >
              <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span className="text-sm font-semibold">Last import summary</span>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setLastResult(null)}>Clear</Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto">
                {lastResult.files.map(f => (
                  <div key={f.collection} className="rounded-lg border p-2.5 text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono font-semibold">{f.collection}</span>
                      {f.errors.length > 0 ? (
                        <Badge variant="destructive" className="text-[10px]">{f.errors.length} errors</Badge>
                      ) : f.imported > 0 ? (
                        <Badge className="text-[10px] bg-emerald-500/15 text-emerald-500 border-emerald-500/30">{f.imported} ok</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">{f.skipped} skipped</Badge>
                      )}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {f.imported} imported · {f.skipped} skipped
                    </div>
                    {f.errors.slice(0, 2).map((err, i) => (
                      <div key={i} className="text-[10px] text-destructive truncate mt-1">{err}</div>
                    ))}
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </CardContent>
      </Card>

      {/* KPI strip */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Database className="h-4 w-4 text-slate-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Collections</div>
            </div>
            <div className="text-lg font-bold">{stats.count}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <HardDrive className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Records</div>
            </div>
            <div className="text-lg font-bold text-emerald-500">{formatNumber(stats.total)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Package className="h-4 w-4 text-violet-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Catalogue</div>
            </div>
            <div className="text-lg font-bold text-violet-500">{formatNumber(stats.groups.Catalogue || 0)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <BookText className="h-4 w-4 text-blue-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Ledgers</div>
            </div>
            <div className="text-lg font-bold text-blue-500">
              {formatNumber((stats.groups.Inventory || 0) + (stats.groups.People || 0) + (stats.groups.Purchases || 0))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Per-collection grid cards */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold">Per-collection import</h3>
          <p className="text-xs text-muted-foreground">Drop a single JSON file into any collection</p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchStatus} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh counts
        </Button>
      </div>

      <div className="space-y-4">
        {Object.entries(grouped).map(([group, items]) => (
          <div key={group}>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">{group}</div>
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map(c => {
                const Icon = ICON_MAP[c.name] || FileJson
                const state = perCollectionState[c.name]
                return (
                  <Card key={c.name} className="overflow-hidden">
                    <CardContent className="p-3.5">
                      <div className="flex items-start gap-2 mb-2">
                        <div className="rounded-lg bg-slate-500/15 p-1.5 text-slate-500">
                          <Icon className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold truncate">{c.label}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">{c.name}</div>
                        </div>
                        <Badge variant="secondary" className="text-[10px]">{formatNumber(c.count)}</Badge>
                      </div>
                      <input
                        ref={(el) => { perCollectionInputRefs.current[c.name] = el }}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) handleSingleCollectionFile(c.name, f)
                        }}
                      />
                      <Button
                        variant="outline" size="sm" className="w-full h-8 text-xs"
                        onClick={() => perCollectionInputRefs.current[c.name]?.click()}
                        disabled={state?.status === 'uploading'}
                      >
                        {state?.status === 'uploading' ? (
                          <><Loader2 className="h-3 w-3 animate-spin" /> Importing…</>
                        ) : (
                          <><Upload className="h-3 w-3" /> Choose JSON</>
                        )}
                      </Button>
                      <AnimatePresence>
                        {state?.status === 'done' && state.result && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="mt-2 pt-2 border-t border-border/40 text-[10px]"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-emerald-500 font-semibold">{state.result.imported} imported</span>
                              {state.result.skipped > 0 && <span className="text-amber-500">{state.result.skipped} skipped</span>}
                            </div>
                            {state.result.errors.slice(0, 1).map((err, i) => (
                              <div key={i} className="text-destructive truncate mt-1">{err}</div>
                            ))}
                          </motion.div>
                        )}
                        {state?.status === 'error' && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="mt-2 pt-2 border-t border-border/40 text-[10px] text-destructive"
                          >
                            {state.error}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ============================================================
// Tab 2: Backup & Clear
// ============================================================
function BackupTab() {
  const [collections, setCollections] = React.useState<CollectionMeta[]>([])
  const [loading, setLoading] = React.useState(true)
  const [downloading, setDownloading] = React.useState(false)
  const [clearAllOpen, setClearAllOpen] = React.useState(false)
  const [clearTarget, setClearTarget] = React.useState<CollectionMeta | null>(null)
  const [confirmText, setConfirmText] = React.useState('')

  const fetchStatus = React.useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<{ collections: CollectionMeta[] }>('/api/data/status')
      setCollections(data.collections)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [])

  React.useEffect(() => { fetchStatus() }, [fetchStatus])

  const totalRecords = React.useMemo(() => collections.reduce((s, c) => s + c.count, 0), [collections])

  async function downloadBackup() {
    setDownloading(true)
    try {
      const res = await fetch('/api/data/export-all', { credentials: 'same-origin' })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Backup failed')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const cd = res.headers.get('content-disposition')
      const filename = cd?.match(/filename="([^"]+)"/)?.[1] || 'grox-backup.zip'
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Backup ZIP downloaded')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setDownloading(false)
    }
  }

  async function clearCollection(c: CollectionMeta) {
    try {
      await api.post(`/api/data/clear/${c.name}`, { confirm: true })
      toast.success(`Cleared ${c.label} (${c.count} records)`)
      setClearTarget(null)
      setConfirmText('')
      fetchStatus()
    } catch { /* toast */ }
  }

  async function clearAll() {
    try {
      const r = await api.post<{ counts: Record<string, number> }>('/api/data/clear', { confirm: true })
      const total = Object.values(r.counts).reduce((s: number, n) => s + (n as number), 0)
      toast.success(`Wiped ${total} records across ${Object.keys(r.counts).length} tables (users, roles, company kept)`)
      setClearAllOpen(false)
      setConfirmText('')
      fetchStatus()
    } catch { /* toast */ }
  }

  return (
    <div className="space-y-4">
      {/* Backup first */}
      <Card className="border-emerald-500/30 bg-emerald-500/5">
        <CardContent className="p-5">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-emerald-500/15 p-2.5 text-emerald-500">
                <Download className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-semibold">Step 1: Download a backup</h3>
                <p className="text-xs text-muted-foreground mt-0.5 max-w-md">
                  Before clearing anything, download a ZIP snapshot of every collection.
                  The ZIP contains one JSON file per table — you can restore it later via the Import tab.
                </p>
              </div>
            </div>
            <Button onClick={downloadBackup} disabled={downloading || loading}>
              {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Download Backup ZIP
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Stats */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Database className="h-4 w-4 text-slate-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Collections</div>
            </div>
            <div className="text-lg font-bold">{collections.length}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <HardDrive className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Records</div>
            </div>
            <div className="text-lg font-bold text-emerald-500">{formatNumber(totalRecords)}</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Protected</div>
            </div>
            <div className="text-lg font-bold text-amber-500">3</div>
            <div className="text-[10px] text-muted-foreground/70">users · roles · company</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Trash2 className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Clearable</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{Math.max(0, collections.length - 3)}</div>
          </CardContent>
        </Card>
      </div>

      {/* Per-collection clear */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Step 2: Clear individual collections</CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Wipe specific collections. Each clear is irreversible — make sure you have a backup.
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={fetchStatus} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </Button>
              <Button variant="destructive" size="sm" onClick={() => { setClearAllOpen(true); setConfirmText('') }}>
                <Trash2 className="h-3.5 w-3.5" /> Clear All
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider">Collection</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Group</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Records</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {collections.map(c => {
                    const isProtected = ['users', 'roles', 'companies'].includes(c.name)
                    return (
                      <TableRow key={c.name} className={isProtected ? 'bg-emerald-500/5' : ''}>
                        <TableCell>
                          <div className="text-sm font-medium">{c.label}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">{c.name}</div>
                        </TableCell>
                        <TableCell><Badge variant="outline" className="text-[10px]">{c.group}</Badge></TableCell>
                        <TableCell className="text-right text-sm font-semibold">{formatNumber(c.count)}</TableCell>
                        <TableCell className="text-right">
                          {isProtected ? (
                            <Badge variant="secondary" className="text-[10px]">
                              <ShieldAlert className="h-3 w-3" /> Protected
                            </Badge>
                          ) : (
                            <Button
                              variant="ghost" size="sm" className="h-7 text-destructive hover:text-destructive"
                              disabled={c.count === 0}
                              onClick={() => { setClearTarget(c); setConfirmText('') }}
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Clear
                            </Button>
                          )}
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

      {/* Clear single dialog */}
      <AlertDialog open={!!clearTarget} onOpenChange={(o) => { if (!o) { setClearTarget(null); setConfirmText('') } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear {clearTarget?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete all {formatNumber(clearTarget?.count || 0)} records in the{' '}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">{clearTarget?.name}</code> collection.
              {' '}Type <code className="text-xs bg-muted px-1 py-0.5 rounded">{clearTarget?.name}</code> below to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            placeholder={clearTarget?.name}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={confirmText !== clearTarget?.name}
              onClick={() => clearTarget && clearCollection(clearTarget)}
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Clear all dialog */}
      <AlertDialog open={clearAllOpen} onOpenChange={(o) => { if (!o) setConfirmText('') }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive flex items-center gap-2">
              <ShieldAlert className="h-5 w-5" /> Clear ALL data?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong className="text-destructive">all</strong> records across every collection
              {' '}EXCEPT <code className="text-xs bg-muted px-1 py-0.5 rounded">users</code>,{' '}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">roles</code>, and{' '}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">companies</code>.
              <br />
              <br />
              We strongly recommend downloading a backup ZIP first. Type{' '}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">CLEAR ALL</code> to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            placeholder="CLEAR ALL"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={confirmText !== 'CLEAR ALL'}
              onClick={clearAll}
            >
              <Trash2 className="h-3.5 w-3.5" /> Wipe Everything
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
