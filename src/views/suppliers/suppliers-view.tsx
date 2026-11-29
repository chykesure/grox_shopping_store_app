// Grox Supermarket — Suppliers view (modern, with charts + pagination + CSV)
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Truck, Search, UserPlus, Mail, Phone, Wallet, Loader2, AlertCircle,
  ArrowRight, Plus, ChevronLeft, ChevronRight, Download, TrendingUp, Package,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNGNCompact, formatNumber, formatDateTime, PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface Supplier {
  id: string; name: string; phone: string | null; email: string | null; address: string | null
  currentBalance: number; isActive: boolean; createdAt: string
}

interface SuppliersResponse {
  suppliers: Supplier[]
  supplyChart: { name: string; value: number }[]
  productsChart: { name: string; count: number }[]
  stats: { totalBalance: number; topSupplier: string; count: number }
}

interface StockInItem {
  id: string; productName: string; sku: string; quantityIn: number; costPrice: number
  balanceAfter: number; referenceNumber: string | null; createdAt: string
}

const PAGE_SIZE = 20
const tooltipStyle = { backgroundColor: 'oklch(0.17 0.018 250)', border: '1px solid oklch(0.25 0.018 250)', borderRadius: '0.5rem', color: 'oklch(0.95 0.005 250)' }

export function SuppliersView() {
  const {user, permissions } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.SUPPLIERS_VIEW, permissions)
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.SUPPLIERS_MANAGE, permissions)

  const [suppliers, setSuppliers] = React.useState<Supplier[]>([])
  const [supplyChart, setSupplyChart] = React.useState<{ name: string; value: number }[]>([])
  const [productsChart, setProductsChart] = React.useState<{ name: string; count: number }[]>([])
  const [stats, setStats] = React.useState({ totalBalance: 0, topSupplier: '—', count: 0 })
  const [loading, setLoading] = React.useState(true)
  const [searchInput, setSearchInput] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [page, setPage] = React.useState(1)
  const [showAdd, setShowAdd] = React.useState(false)
  const [selectedSupplier, setSelectedSupplier] = React.useState<Supplier | null>(null)
  const [stockInItems, setStockInItems] = React.useState<StockInItem[]>([])
  const [loadingItems, setLoadingItems] = React.useState(false)

  React.useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(1) }, 300)
    return () => clearTimeout(t)
  }, [searchInput])

  const fetch = React.useCallback(() => {
    setLoading(true)
    api.get<any>('/api/suppliers', { query: search ? { search } : undefined })
      .then(res => {
        if (Array.isArray(res)) { setSuppliers(res); setSupplyChart([]); setProductsChart([]); setStats({ totalBalance: 0, topSupplier: '—', count: res.length }) }
        else { setSuppliers(res.suppliers || []); setSupplyChart(res.supplyChart || []); setProductsChart(res.productsChart || []); setStats(res.stats || { totalBalance: 0, topSupplier: '—', count: 0 }) }
      })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [search])

  React.useEffect(() => { const t = setTimeout(fetch, 250); return () => clearTimeout(t) }, [fetch])

  const total = suppliers.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const pageData = suppliers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  function exportCSV() {
    const headers = ['Name', 'Phone', 'Email', 'Address', 'Balance', 'Status']
    const rows = suppliers.map(s => [s.name, s.phone || '', s.email || '', s.address || '', s.currentBalance, s.isActive ? 'Active' : 'Inactive'])
    const csv = [headers, ...rows].map(r => r.map(c => `"${c}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `suppliers-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    toast.success('Exported')
  }

  async function openSupplierDetail(s: Supplier) {
    setSelectedSupplier(s)
    setLoadingItems(true)
    setStockInItems([])
    try {
      const res = await api.get<any>('/api/stock/movements', { query: { supplierId: s.id, type: 'STOCK_IN', limit: 500 } })
      if (Array.isArray(res)) setStockInItems(res)
      else setStockInItems(res.items || [])
    } catch { setStockInItems([]) } finally { setLoadingItems(false) }
  }

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">You don't have permission to view suppliers.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2"><Truck className="h-5 w-5 text-primary" /><h2 className="text-lg font-semibold tracking-tight">Suppliers</h2></div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={suppliers.length === 0}><Download className="h-3.5 w-3.5" /> Export</Button>
          {canManage && <Button size="sm" onClick={() => setShowAdd(true)}><UserPlus className="h-3.5 w-3.5" /> Add Supplier</Button>}
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total Suppliers', value: formatNumber(stats.count), icon: Truck, color: 'text-violet-500' },
          { label: 'Total Outstanding', value: formatNGN(stats.totalBalance), icon: Wallet, color: stats.totalBalance > 0 ? 'text-rose-500' : 'text-emerald-500' },
          { label: 'Top Supplier', value: stats.topSupplier, icon: TrendingUp, color: 'text-amber-500' },
          { label: 'Products Supplied', value: formatNumber(productsChart.reduce((a, c) => a + c.count, 0)), icon: Package, color: 'text-blue-500' },
        ].map((kpi, i) => (
          <motion.div key={kpi.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Card><CardContent className="p-5">
              <div className="flex items-start justify-between mb-3"><div className={`rounded-lg bg-accent p-2 ${kpi.color}`}><kpi.icon className="h-4 w-4" /></div></div>
              <div className="text-2xl font-bold tracking-tight truncate">{kpi.value}</div>
              <div className="text-xs text-muted-foreground mt-1">{kpi.label}</div>
            </CardContent></Card>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        {supplyChart.length > 0 && (
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><TrendingUp className="h-4 w-4" /> Supply Value by Supplier</CardTitle><CardDescription className="text-xs">Top 5 by total value</CardDescription></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={supplyChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                  <XAxis dataKey="name" stroke="oklch(0.5 0.012 95)" fontSize={10} tickLine={false} axisLine={false} angle={-15} textAnchor="end" height={60} />
                  <YAxis stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => formatNGNCompact(v).replace('₦', '')} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatNGN(v)} />
                  <Line type="monotone" dataKey="value" stroke="oklch(0.52 0.16 152)" strokeWidth={2.5} dot={{ fill: 'oklch(0.52 0.16 152)', r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
        {productsChart.length > 0 && (
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><Package className="h-4 w-4" /> Products by Supplier</CardTitle><CardDescription className="text-xs">Top 5 by product count</CardDescription></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={productsChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                  <XAxis dataKey="name" stroke="oklch(0.5 0.012 95)" fontSize={10} tickLine={false} axisLine={false} angle={-15} textAnchor="end" height={60} />
                  <YAxis stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [`${v} products`, 'Count']} />
                  <Bar dataKey="count" fill="oklch(0.68 0.19 50)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base flex items-center gap-2"><Truck className="h-4 w-4" /> All Suppliers<Badge variant="secondary" className="text-[10px] font-mono">{total}</Badge></CardTitle>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="Search name / phone / email" className="pl-8 h-9 text-sm w-56" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}</div>
          ) : pageData.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground"><Truck className="h-8 w-8 mx-auto mb-2 opacity-40" />No suppliers found.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Phone</TableHead>
                  <TableHead className="hidden lg:table-cell">Email</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageData.map((s, i) => (
                  <motion.tr key={s.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.015, 0.2) }}
                    className="cursor-pointer hover:bg-accent/40" onClick={() => openSupplierDetail(s)}>
                    <TableCell className="text-xs text-muted-foreground font-mono">{(page - 1) * PAGE_SIZE + i + 1}</TableCell>
                    <TableCell>
                      <div className="text-sm font-medium">{s.name}</div>
                      {!s.isActive && <Badge variant="outline" className="text-[10px]">Inactive</Badge>}
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-sm">
                      {s.phone ? <span className="font-mono">{s.phone}</span> : <span className="text-muted-foreground/40 text-xs">No phone</span>}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-sm">
                      {s.email ? <span className="text-muted-foreground">{s.email}</span> : <span className="text-muted-foreground/40 text-xs">No email</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {s.currentBalance > 0 ? (
                        <span className="text-rose-500 font-medium">{formatNGN(s.currentBalance)}</span>
                      ) : (
                        <span className="text-emerald-500 font-medium">₦0</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={e => { e.stopPropagation(); openSupplierDetail(s) }}>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </motion.tr>
                ))}
              </TableBody>
            </Table>
          )}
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
      <AddSupplierDialog open={showAdd} onOpenChange={setShowAdd} onCreated={() => { setShowAdd(false); fetch() }} />

      {/* Supplier detail drawer */}
      <Sheet open={!!selectedSupplier} onOpenChange={o => !o && setSelectedSupplier(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {selectedSupplier && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2"><Truck className="h-4 w-4" /> {selectedSupplier.name}</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-6 space-y-4">
                {/* Supplier info */}
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg border border-border/40 p-2.5"><div className="text-[10px] uppercase text-muted-foreground flex items-center gap-1"><Phone className="h-3 w-3" /> Phone</div><div className="font-medium">{selectedSupplier.phone || '—'}</div></div>
                  <div className="rounded-lg border border-border/40 p-2.5"><div className="text-[10px] uppercase text-muted-foreground flex items-center gap-1"><Mail className="h-3 w-3" /> Email</div><div className="font-medium truncate">{selectedSupplier.email || '—'}</div></div>
                  <div className="rounded-lg border border-border/40 p-2.5"><div className="text-[10px] uppercase text-muted-foreground flex items-center gap-1"><Wallet className="h-3 w-3" /> Balance</div><div className={`font-bold ${selectedSupplier.currentBalance > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>{formatNGN(selectedSupplier.currentBalance)}</div></div>
                  <div className="rounded-lg border border-border/40 p-2.5"><div className="text-[10px] uppercase text-muted-foreground">Status</div><Badge variant="outline" className={selectedSupplier.isActive ? 'text-emerald-500 border-emerald-500/30' : 'text-muted-foreground'}>{selectedSupplier.isActive ? 'Active' : 'Inactive'}</Badge></div>
                  {selectedSupplier.address && <div className="rounded-lg border border-border/40 p-2.5 col-span-2"><div className="text-[10px] uppercase text-muted-foreground">Address</div><div className="text-sm">{selectedSupplier.address}</div></div>}
                </div>

                <Separator />

                {/* Stock-in items from this supplier */}
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Items Supplied ({stockInItems.length})</div>
                  {loadingItems ? (
                    <div className="space-y-1">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}</div>
                  ) : stockInItems.length === 0 ? (
                    <div className="text-center py-6 text-sm text-muted-foreground">No stock-in records from this supplier.</div>
                  ) : (
                    <div className="space-y-2 max-h-[50vh] overflow-y-auto custom-scroll">
                      {stockInItems.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-3 rounded-lg border border-border/40 p-2.5 hover:bg-accent/30 transition-colors">
                          <div className="h-8 w-8 rounded-lg bg-accent flex items-center justify-center shrink-0"><Package className="h-3.5 w-3.5 text-primary" /></div>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">{item.productName || 'Unknown'}</div>
                            <div className="text-[10px] text-muted-foreground">{item.sku || '—'} · {formatDateTime(item.createdAt)}</div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs text-emerald-500">+{item.quantityIn} pcs</div>
                            <div className="text-sm font-semibold">{formatNGN(item.quantityIn * item.costPrice)}</div>
                            {item.referenceNumber && <div className="text-[10px] text-muted-foreground font-mono">{item.referenceNumber}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Summary */}
                {stockInItems.length > 0 && (
                  <>
                    <Separator />
                    <div className="space-y-1 text-sm">
                      <div className="flex justify-between"><span className="text-muted-foreground">Total Items</span><span>{stockInItems.length}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Total Units</span><span>{formatNumber(stockInItems.reduce((a, i) => a + i.quantityIn, 0))}</span></div>
                      <div className="flex justify-between font-bold text-base"><span>Total Value</span><span className="text-primary">{formatNGN(stockInItems.reduce((a, i) => a + i.quantityIn * i.costPrice, 0))}</span></div>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function AddSupplierDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const [name, setName] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [address, setAddress] = React.useState('')
  const [openingBalance, setOpeningBalance] = React.useState(0)
  const [submitting, setSubmitting] = React.useState(false)

  async function submit() {
    if (!name.trim()) { toast.error('Supplier name is required'); return }
    setSubmitting(true)
    try {
      await api.post('/api/suppliers', { name: name.trim(), phone: phone.trim() || undefined, email: email.trim() || undefined, address: address.trim() || undefined, openingBalance })
      toast.success('Supplier created')
      setName(''); setPhone(''); setEmail(''); setAddress(''); setOpeningBalance(0)
      onCreated()
    } catch { } finally { setSubmitting(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add Supplier</DialogTitle><DialogDescription>Create a new supplier record.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div><Label className="text-xs">Name</Label><Input value={name} onChange={e => setName(e.target.value)} className="h-9" /></div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><Label className="text-xs">Phone</Label><Input value={phone} onChange={e => setPhone(e.target.value)} className="h-9" /></div>
            <div><Label className="text-xs">Email</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} className="h-9" /></div>
          </div>
          <div><Label className="text-xs">Address</Label><Textarea rows={2} value={address} onChange={e => setAddress(e.target.value)} /></div>
          <div><Label className="text-xs">Opening balance (₦ we owe)</Label><Input type="number" step="0.01" value={openingBalance} onChange={e => setOpeningBalance(parseFloat(e.target.value) || 0)} className="h-9" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}>{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}