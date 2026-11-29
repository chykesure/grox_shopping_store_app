// Grox Supermarket — Product Ledger (modern, paginated, CSV export)
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  BookText, Search, Package, TrendingDown, TrendingUp, Calendar,
  AlertCircle, Loader2, ChevronLeft, ChevronRight, Download, X,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatDateTime, formatNumber, PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface MovementRow {
  id: string
  productId: string
  productName: string
  sku: string
  type: string
  quantityIn: number
  quantityOut: number
  balanceAfter: number
  referenceType: string
  referenceNumber: string | null
  note: string | null
  recordedBy: string | null
  recordedByName: string | null
  createdAt: string
}

interface ProductRow {
  id: string
  name: string
  sku: string
  currentStock: number
}

interface MovementsResponse {
  items: MovementRow[]
  total: number
  page: number
  limit: number
  stats: {
    totalIn: number
    totalOut: number
    netBalance: number
    entries: number
    stockInCount: number
    saleCount: number
  }
}

const TYPE_BADGES: Record<string, string> = {
  STOCK_IN: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  STOCK_OUT: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  SALE: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
  RETURN: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  ADJUSTMENT: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  MOVEMENT: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  stock_in: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  stock_out: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  sale: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
  return: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  movement: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
}

const PAGE_SIZE = 20

export function ProductLedgerView() {
  const {user, permissions } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.INVENTORY_LEDGER_VIEW, permissions)

  const [products, setProducts] = React.useState<ProductRow[]>([])
  const [loadingProducts, setLoadingProducts] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [selectedId, setSelectedId] = React.useState<string | null>(null)

  // Ledger state
  const [movements, setMovements] = React.useState<MovementRow[]>([])
  const [total, setTotal] = React.useState(0)
  const [page, setPage] = React.useState(1)
  const [loadingMov, setLoadingMov] = React.useState(false)
  const [stats, setStats] = React.useState({ totalIn: 0, totalOut: 0, netBalance: 0, entries: 0, stockInCount: 0, saleCount: 0 })

  // Filters
  const [typeFilter, setTypeFilter] = React.useState('ALL')
  const [startDate, setStartDate] = React.useState('')
  const [endDate, setEndDate] = React.useState('')

  React.useEffect(() => {
    if (!canView) return
    setLoadingProducts(true)
    api.get<ProductRow[]>('/api/products')
      .then(setProducts)
      .finally(() => setLoadingProducts(false))
      .catch(() => setLoadingProducts(false))
  }, [canView])

  const filteredProducts = React.useMemo(() => {
    if (!search.trim()) return products.slice(0, 50)
    const q = search.toLowerCase()
    return products.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 50)
  }, [products, search])

  const fetchMovements = React.useCallback(async () => {
    if (!selectedId) return
    setLoadingMov(true)
    try {
      const query: Record<string, string | number> = { page, limit: PAGE_SIZE, productId: selectedId }
      if (typeFilter !== 'ALL') query.type = typeFilter
      if (startDate) query.startDate = startDate
      if (endDate) query.endDate = endDate + 'T23:59:59.999Z'
      const res = await api.get<MovementsResponse>('/api/stock/movements', { query })
      if (Array.isArray(res)) {
        setMovements(res)
        setTotal(res.length)
        setStats({ totalIn: 0, totalOut: 0, netBalance: 0, entries: res.length, stockInCount: 0, saleCount: 0 })
      } else {
        setMovements(res.items || [])
        setTotal(res.total || 0)
        setStats(res.stats || { totalIn: 0, totalOut: 0, netBalance: 0, entries: 0, stockInCount: 0, saleCount: 0 })
      }
    } catch {} finally { setLoadingMov(false) }
  }, [selectedId, page, typeFilter, startDate, endDate])

  React.useEffect(() => {
    if (selectedId) fetchMovements()
  }, [fetchMovements])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const selectedProduct = products.find(p => p.id === selectedId)

  function loadMovements(productId: string) {
    setSelectedId(productId)
    setPage(1)
    setTypeFilter('ALL')
    setStartDate('')
    setEndDate('')
  }

  function exportCSV() {
    const headers = ['Date', 'Product', 'SKU', 'Type', 'In', 'Out', 'Balance', 'Reference', 'By']
    const rows = movements.map(m => [m.createdAt, m.productName, m.sku, m.type, m.quantityIn, m.quantityOut, m.balanceAfter, m.referenceNumber || '', m.recordedByName || m.recordedBy || ''])
    const csv = [headers, ...rows].map(r => r.map(c => `"${c}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `product-ledger-${selectedProduct?.name || 'all'}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    toast.success('Exported')
  }

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">You don't have permission to view the product ledger.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <BookText className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Product Ledger</h2>
      </div>

      <div className="grid lg:grid-cols-[300px_1fr] gap-4">
        {/* Product picker */}
        <Card className="h-fit">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><Package className="h-4 w-4" /> Pick Product</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name / SKU" className="pl-9 h-9" />
            </div>
            {loadingProducts ? (
              <div className="space-y-1">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-9 rounded" />)}</div>
            ) : (
              <div className="space-y-1 max-h-[60vh] overflow-y-auto custom-scroll">
                {filteredProducts.map(p => (
                  <button key={p.id} onClick={() => loadMovements(p.id)}
                    className={`w-full text-left rounded-md px-3 py-2 text-sm transition-colors ${selectedId === p.id ? 'bg-primary/15 text-primary border border-primary/30' : 'hover:bg-accent/60 border border-transparent'}`}>
                    <div className="font-medium line-clamp-1">{p.name}</div>
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span className="font-mono">{p.sku}</span>
                      <span>Stock: {p.currentStock}</span>
                    </div>
                  </button>
                ))}
                {filteredProducts.length === 0 && <div className="text-center py-6 text-xs text-muted-foreground">No products found.</div>}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Ledger */}
        <div className="space-y-4">
          {/* Summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Current Balance', value: movements[0]?.balanceAfter != null ? formatNumber(movements[0].balanceAfter) : '—', icon: Package, color: 'text-violet-500' },
              { label: 'Total In', value: formatNumber(stats.totalIn), icon: TrendingUp, color: 'text-emerald-500' },
              { label: 'Total Out', value: formatNumber(stats.totalOut), icon: TrendingDown, color: 'text-rose-500' },
              { label: 'Net Balance', value: formatNumber(stats.netBalance), icon: Calendar, color: 'text-blue-500' },
            ].map((kpi, i) => (
              <motion.div key={kpi.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-2">
                      <div className={`rounded-lg bg-accent p-2 ${kpi.color}`}><kpi.icon className="h-4 w-4" /></div>
                    </div>
                    <div className="text-xl font-bold tracking-tight">{kpi.value}</div>
                    <div className="text-xs text-muted-foreground mt-0.5">{kpi.label}</div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>

          {/* Filters */}
          <Card>
            <CardContent className="p-3">
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-sm font-medium text-muted-foreground">
                  {selectedProduct ? selectedProduct.name : 'Select a product'}
                </span>
                <Badge variant="secondary" className="text-[10px] font-mono">{total} entries</Badge>
                <div className="flex-1" />
                <Select value={typeFilter} onValueChange={v => { setTypeFilter(v); setPage(1) }}>
                  <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All types</SelectItem>
                    <SelectItem value="STOCK_IN">Stock In</SelectItem>
                    <SelectItem value="SALE">Sale</SelectItem>
                    <SelectItem value="RETURN">Return</SelectItem>
                    <SelectItem value="STOCK_OUT">Stock Out</SelectItem>
                    <SelectItem value="MOVEMENT">Movement</SelectItem>
                  </SelectContent>
                </Select>
                <Input type="date" value={startDate} onChange={e => { setStartDate(e.target.value); setPage(1) }} className="h-8 w-36 text-xs" />
                <Input type="date" value={endDate} onChange={e => { setEndDate(e.target.value); setPage(1) }} className="h-8 w-36 text-xs" />
                <Button variant="outline" size="sm" onClick={exportCSV} disabled={movements.length === 0} className="h-8">
                  <Download className="h-3.5 w-3.5" /> Export
                </Button>
                {(typeFilter !== 'ALL' || startDate || endDate) && (
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setTypeFilter('ALL'); setStartDate(''); setEndDate(''); setPage(1) }}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Ledger table */}
          <Card>
            <CardContent className="p-0">
              {!selectedId ? (
                <div className="text-center py-12 text-sm text-muted-foreground">
                  <BookText className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  Pick a product on the left to view its running balance ledger.
                </div>
              ) : loadingMov ? (
                <div className="space-y-1 p-4">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}</div>
              ) : movements.length === 0 ? (
                <div className="text-center py-12 text-sm text-muted-foreground">No ledger entries found.</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">#</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right text-emerald-500">In</TableHead>
                      <TableHead className="text-right text-rose-500">Out</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead className="hidden md:table-cell">Reference</TableHead>
                      <TableHead className="hidden lg:table-cell">Note</TableHead>
                      <TableHead className="hidden md:table-cell">By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movements.map((m, i) => {
                      const badgeClass = TYPE_BADGES[m.type] || TYPE_BADGES[(m.type || '').toLowerCase()] || ''
                      return (
                        <motion.tr key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i * 0.01, 0.15) }}>
                          <TableCell className="text-xs text-muted-foreground font-mono">{(page - 1) * PAGE_SIZE + i + 1}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{formatDateTime(m.createdAt)}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={`text-[10px] ${badgeClass}`}>{(m.type || '').replace(/_/g, ' ')}</Badge>
                          </TableCell>
                          <TableCell className="text-right text-emerald-500 text-xs font-medium">{m.quantityIn > 0 ? `+${m.quantityIn}` : ''}</TableCell>
                          <TableCell className="text-right text-rose-500 text-xs font-medium">{m.quantityOut > 0 ? `-${m.quantityOut}` : ''}</TableCell>
                          <TableCell className="text-right font-bold text-xs">{m.balanceAfter}</TableCell>
                          <TableCell className="hidden md:table-cell text-xs font-mono">{m.referenceNumber || '—'}</TableCell>
                          <TableCell className="hidden lg:table-cell text-xs text-muted-foreground truncate max-w-[150px]">{m.note || '—'}</TableCell>
                          <TableCell className="hidden md:table-cell text-xs">{m.recordedByName || m.recordedBy || '—'}</TableCell>
                        </motion.tr>
                      )
                    })}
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
        </div>
      </div>
    </div>
  )
}