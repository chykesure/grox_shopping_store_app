// Grox Supermarket — Categories view (modern with charts + pagination)
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  FolderTree, Plus, Edit, Trash2, Loader2, AlertCircle, Folder,
  Search, ChevronLeft, ChevronRight, TrendingUp, Package, Wallet, Download,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  LineChart, Line,
} from 'recharts'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNGNCompact, formatNumber, formatDateTime,
  PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface Category {
  id: string
  name: string
  description: string | null
  productCount: number
  salesRevenue: number
  createdAt: string
  updatedAt: string
}

interface CategoriesResponse {
  categories: Category[]
  salesChart: { name: string; revenue: number }[]
  productsChart: { name: string; count: number }[]
}

const PAGE_SIZE = 10

const tooltipStyle = {
  backgroundColor: 'oklch(0.17 0.018 250)',
  border: '1px solid oklch(0.25 0.018 250)',
  borderRadius: '0.5rem',
  color: 'oklch(0.95 0.005 250)',
}

export function CategoriesView() {
  const {user, permissions } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.PRODUCTS_VIEW, permissions)
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.CATEGORIES_MANAGE, permissions)
  const [categories, setCategories] = React.useState<Category[]>([])
  const [salesChart, setSalesChart] = React.useState<{ name: string; revenue: number }[]>([])
  const [productsChart, setProductsChart] = React.useState<{ name: string; count: number }[]>([])
  const [loading, setLoading] = React.useState(true)
  const [showAdd, setShowAdd] = React.useState(false)
  const [editing, setEditing] = React.useState<Category | null>(null)
  const [deleting, setDeleting] = React.useState<Category | null>(null)
  const [search, setSearch] = React.useState('')
  const [page, setPage] = React.useState(1)

  const fetch = React.useCallback(() => {
    setLoading(true)
    api.get<CategoriesResponse>('/api/categories')
      .then(res => {
        if (Array.isArray(res)) {
          // Fallback: old API returns array directly
          setCategories(res as any)
          setSalesChart([])
          setProductsChart([])
        } else {
          setCategories(res.categories || [])
          setSalesChart(res.salesChart || [])
          setProductsChart(res.productsChart || [])
        }
      })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  // Client-side search + pagination
  const filtered = React.useMemo(() => {
    if (!search.trim()) return categories
    const q = search.toLowerCase()
    return categories.filter(c => c.name.toLowerCase().includes(q))
  }, [categories, search])

  const total = filtered.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const pageData = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  // Summary stats
  const totalProducts = categories.reduce((a, c) => a + c.productCount, 0)
  const totalRevenue = categories.reduce((a, c) => a + c.salesRevenue, 0)
  const topCategory = salesChart[0]?.name || '—'

  function exportCSV() {
    const headers = ['Name', 'Description', 'Products', 'Sales Revenue', 'Created']
    const rows = filtered.map(c => [c.name, c.description || '', c.productCount, c.salesRevenue.toFixed(2), c.createdAt])
    const csv = [headers, ...rows].map(r => r.map(x => `"${x}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `categories-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    toast.success('Exported')
  }

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">You don't have permission to view categories.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <FolderTree className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold tracking-tight">Categories</h2>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={categories.length === 0}>
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
          {canManage && <Button size="sm" onClick={() => setShowAdd(true)}><Plus className="h-3.5 w-3.5" /> Add Category</Button>}
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total Categories', value: formatNumber(categories.length), icon: FolderTree, color: 'text-violet-500' },
          { label: 'Total Products', value: formatNumber(totalProducts), icon: Package, color: 'text-blue-500' },
          { label: 'Total Revenue (30d)', value: formatNGNCompact(totalRevenue), icon: TrendingUp, color: 'text-emerald-500' },
          { label: 'Top Category', value: topCategory, icon: Wallet, color: 'text-amber-500' },
        ].map((kpi, i) => (
          <motion.div key={kpi.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Card>
              <CardContent className="p-5">
                <div className="flex items-start justify-between mb-3">
                  <div className={`rounded-lg bg-accent p-2 ${kpi.color}`}><kpi.icon className="h-4 w-4" /></div>
                </div>
                <div className="text-2xl font-bold tracking-tight truncate">{kpi.value}</div>
                <div className="text-xs text-muted-foreground mt-1">{kpi.label}</div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Sales by Category - Line chart */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><TrendingUp className="h-4 w-4" /> Sales by Category</CardTitle>
            <CardDescription className="text-xs">Revenue (last 30 days)</CardDescription>
          </CardHeader>
          <CardContent>
            {salesChart.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">No sales data</div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={salesChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                  <XAxis dataKey="name" stroke="oklch(0.5 0.012 95)" fontSize={10} tickLine={false} axisLine={false} angle={-20} textAnchor="end" height={60} />
                  <YAxis stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => formatNGNCompact(v).replace('₦', '')} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatNGN(v)} />
                  <Line type="monotone" dataKey="revenue" stroke="oklch(0.52 0.16 152)" strokeWidth={2.5} dot={{ fill: 'oklch(0.52 0.16 152)', r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Products by Category - Bar chart */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><Package className="h-4 w-4" /> Products by Category</CardTitle>
            <CardDescription className="text-xs">Product count per category</CardDescription>
          </CardHeader>
          <CardContent>
            {productsChart.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">No product data</div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={productsChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                  <XAxis dataKey="name" stroke="oklch(0.5 0.012 95)" fontSize={10} tickLine={false} axisLine={false} angle={-20} textAnchor="end" height={60} />
                  <YAxis stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${v} products`, 'Count']} />
                  <Bar dataKey="count" fill="oklch(0.68 0.19 50)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base flex items-center gap-2">
              <Folder className="h-4 w-4" /> All Categories
              <Badge variant="secondary" className="text-[10px] font-mono">{total}</Badge>
            </CardTitle>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} placeholder="Search category..." className="pl-8 h-9 text-sm w-48" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}</div>
          ) : pageData.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              <FolderTree className="h-8 w-8 mx-auto mb-2 opacity-40" /> No categories found.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Description</TableHead>
                  <TableHead className="text-right">Products</TableHead>
                  <TableHead className="text-right">Revenue (30d)</TableHead>
                  <TableHead className="hidden lg:table-cell">Created</TableHead>
                  {canManage && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageData.map((c, i) => (
                  <motion.tr key={c.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.2) }}>
                    <TableCell className="text-xs text-muted-foreground font-mono">{(page - 1) * PAGE_SIZE + i + 1}</TableCell>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground">{c.description || '—'}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant="outline" className="text-[10px] font-mono">{c.productCount}</Badge>
                    </TableCell>
                    <TableCell className="text-right text-sm font-semibold text-primary">{c.salesRevenue > 0 ? formatNGNCompact(c.salesRevenue) : '—'}</TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{formatDateTime(c.createdAt)}</TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditing(c)}><Edit className="h-3.5 w-3.5" /></Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => setDeleting(c)}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      </TableCell>
                    )}
                  </motion.tr>
                ))}
              </TableBody>
            </Table>
          )}

          {/* Pagination */}
          {total > PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
              <div className="text-xs text-muted-foreground">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}</div>
              <div className="flex gap-1">
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={page === 1} onClick={() => setPage(p => p - 1)}><ChevronLeft className="h-3.5 w-3.5" /></Button>
                <div className="flex items-center px-2 text-xs">{page} / {totalPages}</div>
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}><ChevronRight className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add dialog */}
      <CategoryDialog open={showAdd} onOpenChange={setShowAdd} onSaved={() => { setShowAdd(false); fetch() }} title="Add Category" description="Create a new product category." />

      {/* Edit dialog */}
      <CategoryDialog open={!!editing} onOpenChange={o => !o && setEditing(null)} onSaved={() => { setEditing(null); fetch() }} initial={editing} title="Edit Category" description="Update category details." />

      {/* Delete confirm */}
      <AlertDialog open={!!deleting} onOpenChange={o => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete category?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently remove <strong>{deleting?.name}</strong>. You can only delete categories with no products assigned.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={async () => {
              if (!deleting) return
              try { await api.delete(`/api/categories/${deleting.id}`); toast.success('Category deleted'); setDeleting(null); fetch() } catch {}
            }}><Trash2 className="h-3.5 w-3.5" /> Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function CategoryDialog({ open, onOpenChange, onSaved, initial, title, description }: {
  open: boolean; onOpenChange: (v: boolean) => void; onSaved: () => void; initial?: Category | null; title: string; description: string
}) {
  const [name, setName] = React.useState('')
  const [desc, setDesc] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => { if (open) { setName(initial?.name || ''); setDesc(initial?.description || '') } }, [open, initial])

  async function submit() {
    if (!name.trim()) { toast.error('Name is required'); return }
    setSubmitting(true)
    try {
      if (initial) { await api.put(`/api/categories/${initial.id}`, { name: name.trim(), description: desc.trim() }); toast.success('Category updated') }
      else { await api.post('/api/categories', { name: name.trim(), description: desc.trim() }); toast.success('Category created') }
      onSaved()
    } catch {} finally { setSubmitting(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div><Label className="text-xs">Name</Label><Input value={name} onChange={e => setName(e.target.value)} className="h-9" /></div>
          <div><Label className="text-xs">Description (optional)</Label><Textarea rows={2} value={desc} onChange={e => setDesc(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}>{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{initial ? 'Update' : 'Create'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}