// Grox Supermarket — Assets (ERP) view
// 2 tabs: Asset Register | Categories
'use client'

import * as React from 'react'
import { toast } from 'sonner'
import {
  Building2, Plus, Search, Edit3, Trash2, Loader2, AlertCircle, Save,
  RefreshCw, TrendingDown, Tag, DollarSign, Package,
  CheckCircle2, XCircle, History, Layers,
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
  formatNGN, formatNGNCompact, formatDate, formatDateTime, PERMISSIONS, hasPermission,
} from '@/lib/constants'

// ============================================================
// Types
// ============================================================
interface Asset {
  id: string
  assetTag: string
  name: string
  categoryId: string | null
  categoryName: string | null
  description: string | null
  serialNumber: string | null
  location: string | null
  assignedTo: string | null
  purchaseDate: string
  purchaseCost: number
  currentValue: number
  salvageValue: number
  usefulLife: number
  status: string
  condition: string
  createdAt: string
  updatedAt: string
  logs?: AssetLog[]
}

interface AssetLog {
  id: string
  eventType: string
  amount: number
  description: string | null
  recordedByName: string | null
  createdAt: string
}

interface AssetCategory {
  id: string
  name: string
  description: string | null
  usefulLife: number
  depreciationMethod: string
  assetCount?: number
  createdAt: string
  updatedAt: string
}

const STATUS_BADGES: Record<string, string> = {
  IN_SERVICE: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  UNDER_MAINTENANCE: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  STORED: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  DISPOSED: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
}

// ============================================================
// Main view
// ============================================================
export function AssetsView() {
  const {user, permissions } = useAuth()
  const canAccess = hasPermission(user?.role || 'CASHIER', PERMISSIONS.ERP_ASSETS, permissions)

  if (!canAccess) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don&apos;t have permission to access the Assets module.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Hero header */}
      <Card className="relative overflow-hidden border-0">
        <div className="absolute inset-0 bg-gradient-to-br from-teal-500 via-cyan-600 to-cyan-800" />
        <div className="absolute inset-0 opacity-15" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, white 0%, transparent 50%), radial-gradient(circle at 80% 70%, white 0%, transparent 45%)' }} />
        <CardContent className="relative p-6 text-white">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 backdrop-blur">
              <Building2 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-2xl font-bold tracking-tight drop-shadow">Asset Management</h2>
              <p className="text-xs text-white/80 mt-0.5">
                Fixed asset register · depreciation · disposal tracking
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="register">
        <TabsList>
          <TabsTrigger value="register"><Package className="h-3.5 w-3.5" /> Asset Register</TabsTrigger>
          <TabsTrigger value="categories"><Layers className="h-3.5 w-3.5" /> Categories</TabsTrigger>
        </TabsList>

        <TabsContent value="register"><RegisterTab /></TabsContent>
        <TabsContent value="categories"><CategoriesTab /></TabsContent>
      </Tabs>
    </div>
  )
}

// ============================================================
// Tab 1: Asset Register
// ============================================================
function RegisterTab() {
  const [assets, setAssets] = React.useState<Asset[]>([])
  const [categories, setCategories] = React.useState<AssetCategory[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [statusFilter, setStatusFilter] = React.useState<string>('all')
  const [catFilter, setCatFilter] = React.useState<string>('all')
  const [editing, setEditing] = React.useState<Asset | null>(null)
  const [showForm, setShowForm] = React.useState(false)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [deleteId, setDeleteId] = React.useState<string | null>(null)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {}
      if (search) params.search = search
      if (statusFilter !== 'all') params.status = statusFilter
      if (catFilter !== 'all') params.categoryId = catFilter
      const [a, c] = await Promise.all([
        api.get<Asset[]>('/api/assets', { query: params }),
        api.get<AssetCategory[]>('/api/assets/categories'),
      ])
      setAssets(a)
      setCategories(c)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [search, statusFilter, catFilter])

  React.useEffect(() => { fetch() }, [fetch])

  const stats = React.useMemo(() => {
    let totalCost = 0, totalValue = 0, inService = 0, disposed = 0
    for (const a of assets) {
      totalCost += a.purchaseCost
      totalValue += a.currentValue
      if (a.status === 'IN_SERVICE') inService++
      if (a.status === 'DISPOSED') disposed++
    }
    return { totalCost, totalValue, inService, disposed, count: assets.length, depreciation: totalCost - totalValue }
  }, [assets])

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Package className="h-4 w-4 text-teal-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Assets</div>
            </div>
            <div className="text-lg font-bold">{stats.count}</div>
            <div className="text-[10px] text-muted-foreground/70">{stats.inService} in service</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <DollarSign className="h-4 w-4 text-emerald-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Cost</div>
            </div>
            <div className="text-lg font-bold text-emerald-500">{formatNGNCompact(stats.totalCost)}</div>
            <div className="text-[10px] text-muted-foreground/70">purchase value</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingDown className="h-4 w-4 text-amber-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Current Value</div>
            </div>
            <div className="text-lg font-bold text-amber-500">{formatNGNCompact(stats.totalValue)}</div>
            <div className="text-[10px] text-muted-foreground/70">after depreciation</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <TrendingDown className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Accum. Depr.</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{formatNGNCompact(stats.depreciation)}</div>
            <div className="text-[10px] text-muted-foreground/70">cost - current</div>
          </CardContent>
        </Card>
        <Card className="card-accent-top">
          <CardContent className="p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <XCircle className="h-4 w-4 text-rose-500" />
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Disposed</div>
            </div>
            <div className="text-lg font-bold text-rose-500">{stats.disposed}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Asset Register</CardTitle>
              <CardDescription className="text-xs mt-0.5">All fixed assets with depreciation tracking</CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search tag/name…" value={search}
                  onChange={(e) => setSearch(e.target.value)} className="pl-8 h-9 w-44" />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 w-36"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="IN_SERVICE">In Service</SelectItem>
                  <SelectItem value="UNDER_MAINTENANCE">Under Maintenance</SelectItem>
                  <SelectItem value="STORED">Stored</SelectItem>
                  <SelectItem value="DISPOSED">Disposed</SelectItem>
                </SelectContent>
              </Select>
              <Select value={catFilter} onValueChange={setCatFilter}>
                <SelectTrigger className="h-9 w-44"><SelectValue placeholder="Category" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {categories.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={fetch} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </Button>
              <Button size="sm" onClick={() => { setEditing(null); setShowForm(true) }}>
                <Plus className="h-3.5 w-3.5" /> New Asset
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : assets.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">No assets found.</div>
          ) : (
            <div className="max-h-[600px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="sticky top-0 bg-card z-10">
                    <TableHead className="text-[11px] uppercase tracking-wider w-32">Asset Tag</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Name</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Location</TableHead>
                    <TableHead className="text-[11px] uppercase tracking-wider">Purchased</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Cost</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Current Value</TableHead>
                    <TableHead className="text-center text-[11px] uppercase tracking-wider">Status</TableHead>
                    <TableHead className="text-right text-[11px] uppercase tracking-wider">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assets.map(a => (
                    <TableRow key={a.id} className="cursor-pointer" onClick={() => setDetailId(a.id)}>
                      <TableCell className="font-mono text-xs font-semibold">{a.assetTag}</TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{a.name}</div>
                        {a.categoryName && <div className="text-[10px] text-muted-foreground">{a.categoryName}</div>}
                      </TableCell>
                      <TableCell className="text-xs">{a.location || '-'}</TableCell>
                      <TableCell className="text-xs">{formatDate(a.purchaseDate)}</TableCell>
                      <TableCell className="text-right text-xs">{formatNGN(a.purchaseCost)}</TableCell>
                      <TableCell className={`text-right text-sm font-semibold ${a.currentValue < a.purchaseCost ? 'text-amber-500' : 'text-emerald-500'}`}>
                        {formatNGN(a.currentValue)}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="outline" className={`text-[10px] ${STATUS_BADGES[a.status] || ''}`}>
                          {a.status.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setEditing(a); setShowForm(true) }}>
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setDeleteId(a.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={4} className="text-xs font-bold">Totals</TableCell>
                    <TableCell className="text-right text-xs font-bold text-emerald-500">{formatNGN(stats.totalCost)}</TableCell>
                    <TableCell className="text-right text-xs font-bold text-amber-500">{formatNGN(stats.totalValue)}</TableCell>
                    <TableCell colSpan={2} />
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AssetFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        editing={editing}
        categories={categories}
        onSaved={() => { setShowForm(false); fetch() }}
      />

      <AssetDetailDialog
        assetId={detailId}
        onOpenChange={(o) => !o && setDetailId(null)}
        onDepreciated={fetch}
      />

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this asset?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the asset and its depreciation log. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                if (!deleteId) return
                try {
                  await api.delete(`/api/assets/${deleteId}`)
                  toast.success('Asset deleted')
                  setDeleteId(null)
                  fetch()
                } catch { /* toast */ }
              }}
            >Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function AssetFormDialog({
  open, onOpenChange, editing, categories, onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  editing: Asset | null
  categories: AssetCategory[]
  onSaved: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [form, setForm] = React.useState({
    name: '', assetTag: '', categoryId: 'none', description: '', serialNumber: '',
    location: '', assignedTo: '', purchaseDate: '', purchaseCost: '0',
    salvageValue: '0', usefulLife: '5', status: 'IN_SERVICE', condition: 'GOOD',
  })

  React.useEffect(() => {
    if (open) {
      if (editing) {
        setForm({
          name: editing.name,
          assetTag: editing.assetTag,
          categoryId: editing.categoryId || 'none',
          description: editing.description || '',
          serialNumber: editing.serialNumber || '',
          location: editing.location || '',
          assignedTo: editing.assignedTo || '',
          purchaseDate: editing.purchaseDate.slice(0, 10),
          purchaseCost: String(editing.purchaseCost),
          salvageValue: String(editing.salvageValue),
          usefulLife: String(editing.usefulLife),
          status: editing.status,
          condition: editing.condition,
        })
      } else {
        setForm({
          name: '', assetTag: '', categoryId: 'none', description: '', serialNumber: '',
          location: '', assignedTo: '', purchaseDate: new Date().toISOString().slice(0, 10),
          purchaseCost: '0', salvageValue: '0', usefulLife: '5',
          status: 'IN_SERVICE', condition: 'GOOD',
        })
      }
    }
  }, [open, editing])

  async function save() {
    if (!form.name.trim()) {
      toast.error('Asset name is required')
      return
    }
    setSaving(true)
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        assetTag: form.assetTag.trim() || undefined,
        categoryId: form.categoryId !== 'none' ? form.categoryId : undefined,
        description: form.description.trim() || null,
        serialNumber: form.serialNumber.trim() || null,
        location: form.location.trim() || null,
        assignedTo: form.assignedTo.trim() || null,
        purchaseDate: form.purchaseDate || undefined,
        purchaseCost: parseFloat(form.purchaseCost) || 0,
        salvageValue: parseFloat(form.salvageValue) || 0,
        usefulLife: parseInt(form.usefulLife) || 5,
        status: form.status,
        condition: form.condition,
      }
      if (editing) {
        await api.put(`/api/assets/${editing.id}`, payload)
        toast.success('Asset updated')
      } else {
        await api.post('/api/assets', payload)
        toast.success('Asset added')
      }
      onSaved()
    } catch { /* toast */ } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Asset' : 'New Asset'}</DialogTitle>
          <DialogDescription>
            {editing ? 'Update asset details' : 'Register a new fixed asset'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Name *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Asset Tag (auto if blank)</Label>
              <Input value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} placeholder="auto-generated" className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Category</Label>
              <Select value={form.categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Select category" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No category</SelectItem>
                  {categories.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Serial Number</Label>
              <Input value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Location</Label>
              <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Warehouse A / Office 3" className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Assigned To</Label>
              <Input value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })} className="mt-1" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">Purchase Date</Label>
              <Input type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Purchase Cost *</Label>
              <Input type="number" step="0.01" value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Salvage Value</Label>
              <Input type="number" step="0.01" value={form.salvageValue} onChange={(e) => setForm({ ...form, salvageValue: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Useful Life (yrs)</Label>
              <Input type="number" value={form.usefulLife} onChange={(e) => setForm({ ...form, usefulLife: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="IN_SERVICE">In Service</SelectItem>
                  <SelectItem value="UNDER_MAINTENANCE">Under Maintenance</SelectItem>
                  <SelectItem value="STORED">Stored</SelectItem>
                  <SelectItem value="DISPOSED">Disposed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Condition</Label>
              <Select value={form.condition} onValueChange={(v) => setForm({ ...form, condition: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="NEW">New</SelectItem>
                  <SelectItem value="GOOD">Good</SelectItem>
                  <SelectItem value="FAIR">Fair</SelectItem>
                  <SelectItem value="POOR">Poor</SelectItem>
                  <SelectItem value="DAMAGED">Damaged</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs">Description</Label>
            <Textarea rows={2} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {editing ? 'Save Changes' : 'Register Asset'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AssetDetailDialog({
  assetId, onOpenChange, onDepreciated,
}: {
  assetId: string | null
  onOpenChange: (o: boolean) => void
  onDepreciated: () => void
}) {
  const [asset, setAsset] = React.useState<Asset | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [acting, setActing] = React.useState(false)
  const [showDispose, setShowDispose] = React.useState(false)

  const fetch = React.useCallback(async () => {
    if (!assetId) return
    setLoading(true)
    try {
      const a = await api.get<Asset>(`/api/assets/${assetId}`)
      setAsset(a)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [assetId])

  React.useEffect(() => {
    if (assetId) fetch()
    else setAsset(null)
  }, [assetId, fetch])

  async function depreciate() {
    if (!assetId) return
    setActing(true)
    try {
      await api.post(`/api/assets/${assetId}/depreciate`, { years: 1 })
      toast.success('Depreciation applied for 1 year')
      await fetch()
      onDepreciated()
    } catch { /* toast */ } finally { setActing(false) }
  }

  async function dispose(method: string, salePrice: number, note: string) {
    if (!assetId) return
    setActing(true)
    try {
      await api.post(`/api/assets/${assetId}/dispose`, { method, salePrice, note })
      toast.success(`Asset ${method.toLowerCase()}`)
      setShowDispose(false)
      await fetch()
      onDepreciated()
    } catch { /* toast */ } finally { setActing(false) }
  }

  const schedule = React.useMemo(() => {
    if (!asset) return []
    const annual = asset.usefulLife > 0 ? (asset.purchaseCost - asset.salvageValue) / asset.usefulLife : 0
    const rows: Array<{ year: number; depreciation: number; bookValue: number }> = []
    let bv = asset.purchaseCost
    for (let y = 1; y <= asset.usefulLife; y++) {
      const dep = Math.min(annual, bv - asset.salvageValue)
      bv -= dep
      rows.push({ year: y, depreciation: dep, bookValue: Math.max(bv, asset.salvageValue) })
    }
    return rows
  }, [asset])

  return (
    <>
      <Dialog open={!!assetId} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-teal-500" />
              {asset?.name || 'Asset Detail'}
            </DialogTitle>
            <DialogDescription className="font-mono">{asset?.assetTag}</DialogDescription>
          </DialogHeader>
          {loading || !asset ? (
            <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-8" />)}</div>
          ) : (
            <div className="space-y-4">
              {/* KPIs */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Purchase Cost</div>
                  <div className="text-base font-bold text-emerald-500">{formatNGN(asset.purchaseCost)}</div>
                </div>
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Current Value</div>
                  <div className="text-base font-bold text-amber-500">{formatNGN(asset.currentValue)}</div>
                </div>
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Accum. Depr.</div>
                  <div className="text-base font-bold text-rose-500">{formatNGN(asset.purchaseCost - asset.currentValue)}</div>
                </div>
              </div>

              {/* Details */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><span className="text-muted-foreground">Category:</span> {asset.categoryName || '-'}</div>
                <div><span className="text-muted-foreground">Serial:</span> {asset.serialNumber || '-'}</div>
                <div><span className="text-muted-foreground">Location:</span> {asset.location || '-'}</div>
                <div><span className="text-muted-foreground">Assigned to:</span> {asset.assignedTo || '-'}</div>
                <div><span className="text-muted-foreground">Purchased:</span> {formatDate(asset.purchaseDate)}</div>
                <div><span className="text-muted-foreground">Useful life:</span> {asset.usefulLife} years</div>
                <div><span className="text-muted-foreground">Salvage:</span> {formatNGN(asset.salvageValue)}</div>
                <div>
                  <span className="text-muted-foreground">Status:</span>{' '}
                  <Badge variant="outline" className={`text-[10px] ${STATUS_BADGES[asset.status] || ''}`}>
                    {asset.status.replace(/_/g, ' ')}
                  </Badge>
                </div>
              </div>

              {/* Depreciation schedule */}
              <div className="rounded-lg border overflow-hidden">
                <div className="px-3 py-2 bg-muted/30 text-xs font-semibold flex items-center gap-2">
                  <TrendingDown className="h-3.5 w-3.5 text-rose-500" /> Straight-Line Depreciation Schedule
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Year</TableHead>
                      <TableHead className="text-right text-xs">Annual Depr.</TableHead>
                      <TableHead className="text-right text-xs">Book Value (EoY)</TableHead>
                      <TableHead className="text-center text-xs">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {schedule.map(row => {
                      const isPast = asset.currentValue <= row.bookValue + 0.01 && asset.currentValue >= row.bookValue - 0.01
                      const isApplied = asset.currentValue <= row.bookValue + 0.01
                      return (
                        <TableRow key={row.year} className={isPast ? 'bg-amber-500/10' : isApplied ? 'opacity-50' : ''}>
                          <TableCell className="text-xs font-mono">Y{row.year}</TableCell>
                          <TableCell className="text-right text-xs text-rose-500">{formatNGN(row.depreciation)}</TableCell>
                          <TableCell className="text-right text-xs font-semibold">{formatNGN(row.bookValue)}</TableCell>
                          <TableCell className="text-center">
                            {isPast ? <Badge className="text-[10px] bg-amber-500/15 text-amber-500 border-amber-500/30">Current</Badge>
                              : isApplied ? <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground mx-auto" />
                              : <span className="text-[10px] text-muted-foreground">pending</span>}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Logs */}
              {asset.logs && asset.logs.length > 0 && (
                <div className="rounded-lg border overflow-hidden">
                  <div className="px-3 py-2 bg-muted/30 text-xs font-semibold flex items-center gap-2">
                    <History className="h-3.5 w-3.5 text-blue-500" /> Activity Log
                  </div>
                  <div className="max-h-40 overflow-y-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs">Event</TableHead>
                          <TableHead className="text-right text-xs">Amount</TableHead>
                          <TableHead className="text-xs">Description</TableHead>
                          <TableHead className="text-xs">Date</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {asset.logs.map(l => (
                          <TableRow key={l.id}>
                            <TableCell className="text-xs font-mono">{l.eventType}</TableCell>
                            <TableCell className="text-right text-xs">{l.amount > 0 ? formatNGN(l.amount) : '-'}</TableCell>
                            <TableCell className="text-xs text-muted-foreground truncate max-w-xs">{l.description || '-'}</TableCell>
                            <TableCell className="text-xs">{formatDateTime(l.createdAt)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Close</Button>
                <Button
                  variant="outline" size="sm" onClick={depreciate}
                  disabled={acting || asset.status === 'DISPOSED' || asset.currentValue <= asset.salvageValue + 0.01}
                >
                  {acting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TrendingDown className="h-3.5 w-3.5" />}
                  Depreciate 1 Year
                </Button>
                <Button
                  variant="destructive" size="sm" onClick={() => setShowDispose(true)}
                  disabled={acting || asset.status === 'DISPOSED'}
                >
                  <XCircle className="h-3.5 w-3.5" /> Dispose
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <DisposeDialog
        open={showDispose}
        onOpenChange={setShowDispose}
        onConfirm={dispose}
        loading={acting}
      />
    </>
  )
}

function DisposeDialog({
  open, onOpenChange, onConfirm, loading,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onConfirm: (method: string, salePrice: number, note: string) => void
  loading: boolean
}) {
  const [method, setMethod] = React.useState('SCRAPPED')
  const [salePrice, setSalePrice] = React.useState('0')
  const [note, setNote] = React.useState('')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dispose Asset</DialogTitle>
          <DialogDescription>Mark this asset as disposed — this cannot be undone.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Disposal Method</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="SOLD">Sold</SelectItem>
                <SelectItem value="SCRAPPED">Scrapped</SelectItem>
                <SelectItem value="DONATED">Donated</SelectItem>
                <SelectItem value="LOST">Lost</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {method === 'SOLD' && (
            <div>
              <Label className="text-xs">Sale Price</Label>
              <Input type="number" step="0.01" value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)} className="mt-1" />
            </div>
          )}
          <div>
            <Label className="text-xs">Note (optional)</Label>
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="destructive" disabled={loading} onClick={() => onConfirm(method, parseFloat(salePrice) || 0, note.trim())}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
            Confirm Disposal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================
// Tab 2: Categories
// ============================================================
function CategoriesTab() {
  const [categories, setCategories] = React.useState<AssetCategory[]>([])
  const [loading, setLoading] = React.useState(true)
  const [editing, setEditing] = React.useState<AssetCategory | null>(null)
  const [showForm, setShowForm] = React.useState(false)

  const fetch = React.useCallback(async () => {
    setLoading(true)
    try {
      const c = await api.get<AssetCategory[]>('/api/assets/categories')
      setCategories(c)
    } catch { /* toast */ } finally { setLoading(false) }
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          {categories.length} categor{categories.length === 1 ? 'y' : 'ies'} registered
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={fetch} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button size="sm" onClick={() => { setEditing(null); setShowForm(true) }}>
            <Plus className="h-3.5 w-3.5" /> New Category
          </Button>
        </div>
      </div>

      <div className="grid gap-3 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        {categories.map(c => (
          <Card key={c.id} className="card-accent-top">
            <CardContent className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-teal-500/15 p-2">
                    <Layers className="h-4 w-4 text-teal-500" />
                  </div>
                  <div>
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-[10px] text-muted-foreground">{c.depreciationMethod.replace(/_/g, ' ')}</div>
                  </div>
                </div>
                <Button variant="ghost" size="icon" className="h-7 w-7"
                  onClick={() => { setEditing(c); setShowForm(true) }}>
                  <Edit3 className="h-3.5 w-3.5" />
                </Button>
              </div>
              {c.description && <p className="text-xs text-muted-foreground mt-2">{c.description}</p>}
              <div className="mt-3 flex items-center gap-2">
                <Badge variant="secondary" className="text-[10px]">{c.assetCount || 0} assets</Badge>
                <Badge variant="outline" className="text-[10px]">{c.usefulLife}y life</Badge>
              </div>
            </CardContent>
          </Card>
        ))}
        {loading && categories.length === 0 && (
          <>{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</>
        )}
      </div>

      <CategoryFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        editing={editing}
        onSaved={() => { setShowForm(false); fetch() }}
      />
    </div>
  )
}

function CategoryFormDialog({
  open, onOpenChange, editing, onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  editing: AssetCategory | null
  onSaved: () => void
}) {
  const [saving, setSaving] = React.useState(false)
  const [form, setForm] = React.useState({
    name: '', description: '', usefulLife: '5', depreciationMethod: 'STRAIGHT_LINE',
  })

  React.useEffect(() => {
    if (open) {
      if (editing) {
        setForm({
          name: editing.name,
          description: editing.description || '',
          usefulLife: String(editing.usefulLife),
          depreciationMethod: editing.depreciationMethod,
        })
      } else {
        setForm({ name: '', description: '', usefulLife: '5', depreciationMethod: 'STRAIGHT_LINE' })
      }
    }
  }, [open, editing])

  async function save() {
    if (!form.name.trim()) {
      toast.error('Category name is required')
      return
    }
    setSaving(true)
    try {
      await api.post('/api/assets/categories', {
        name: form.name.trim(),
        description: form.description.trim() || null,
        usefulLife: parseInt(form.usefulLife) || 5,
        depreciationMethod: form.depreciationMethod,
      })
      toast.success('Category created')
      onSaved()
    } catch { /* toast */ } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Asset Category</DialogTitle>
          <DialogDescription>Categories define default useful life & depreciation method</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Name *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Useful Life (yrs)</Label>
              <Input type="number" value={form.usefulLife}
                onChange={(e) => setForm({ ...form, usefulLife: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Method</Label>
              <Select value={form.depreciationMethod} onValueChange={(v) => setForm({ ...form, depreciationMethod: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="STRAIGHT_LINE">Straight Line</SelectItem>
                  <SelectItem value="DECLINING">Declining Balance</SelectItem>
                  <SelectItem value="UNITS_OF_PRODUCTION">Units of Production</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs">Description</Label>
            <Textarea rows={2} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
