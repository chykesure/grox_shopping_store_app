// Grox Supermarket — Sales History view (modern, server-side stats + search)
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  ShoppingCart, Search, Download, ChevronLeft, ChevronRight,
  Calendar, AlertCircle, RefreshCw, Receipt as ReceiptIcon, Eye,
  TrendingUp, TrendingDown, Receipt, Wallet, Package2, DollarSign, Percent,
  Banknote, Smartphone, Landmark, CreditCard, ArrowLeftRight, Lock,
  Wine, Coffee, Cookie, Milk, Tag,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAppStore } from '@/lib/store'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNumber, formatDateTime,
  PERMISSIONS, hasPermission,
} from '@/lib/constants'
import type { PaymentMode, SaleStatus } from '@/lib/types'

interface SaleItem {
  productId: string
  productName: string
  sku: string
  quantity: number
  price: number
  subtotal: number
  type: 'RETAIL' | 'WHOLESALE'
  packCount?: number
}

interface SaleRow {
  id: string
  invoiceNumber: string
  items: SaleItem[]
  subtotal: number
  discount: number
  total: number
  cost: number
  profit: number
  paymentMode: PaymentMode
  customerId: string | null
  customerName: string | null
  cashierId: string | null
  cashierName: string | null
  status: SaleStatus
  note: string | null
  createdAt: string
}

interface SalesResponse {
  items: SaleRow[]
  total: number
  page: number
  limit: number
  stats: {
    totalSales: number
    totalTransactions: number
    avgOrder: number
    totalItemsSold: number
    totalCost: number
    totalProfit: number
  } | null
}

const STATUS_COLORS: Record<string, string> = {
  COMPLETED: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  CANCELLED: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  PENDING: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  PARTIALLY_RETURNED: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  FULLY_REFUNDED: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  completed: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  cancelled: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  pending: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
}

const PAYMENT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  CASH: Banknote,
  MOBILE_MONEY: Smartphone,
  BANK_TRANSFER: Landmark,
  POS: CreditCard,
  CARD: CreditCard,
  CREDIT: ArrowLeftRight,
}

function getProductIcon(name: string) {
  const n = (name || '').toLowerCase()
  if (n.includes('malt') || n.includes('beer') || n.includes('wine') || n.includes('bitter') || n.includes('drink') || n.includes('spirit')) return Wine
  if (n.includes('milo') || n.includes('coffee') || n.includes('tea') || n.includes('cocoa')) return Coffee
  if (n.includes('milk') || n.includes('cream') || n.includes('yogurt')) return Milk
  if (n.includes('biscuit') || n.includes('cookie') || n.includes('snack') || n.includes('chocolate') || n.includes('candy')) return Cookie
  return Tag
}

const PAGE_SIZE = 20

export function SalesView() {
  const {user, permissions } = useAuth()
  const { setActiveView } = useAppStore()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_SALES, permissions)
  // Money summary (Total Sales / Cost / Profit / Avg Order) is restricted:
  // only roles granted "Sales History Totals" may see it. Server also strips
  // the figures (stats: null) for callers without the permission.
  const canViewTotals = hasPermission(user?.role || 'CASHIER', PERMISSIONS.SALES_TOTALS_VIEW, permissions)

  const [sales, setSales] = React.useState<SaleRow[]>([])
  const [total, setTotal] = React.useState(0)
  const [page, setPage] = React.useState(1)
  const [loading, setLoading] = React.useState(true)
  const [selectedSale, setSelectedSale] = React.useState<SaleRow | null>(null)
  const [stats, setStats] = React.useState({ totalSales: 0, totalTransactions: 0, avgOrder: 0, totalItemsSold: 0, totalCost: 0, totalProfit: 0 })
  // true when the server refused the totals (role lacks the permission)
  const [totalsRestricted, setTotalsRestricted] = React.useState(false)

  // Filters
  const [startDate, setStartDate] = React.useState('2025-11-01')
  const [endDate, setEndDate] = React.useState('')
  const [paymentMode, setPaymentMode] = React.useState('ALL')

  // Search — debounced (triggers server search after 500ms)
  const [searchInput, setSearchInput] = React.useState('')
  const [search, setSearch] = React.useState('')

  const canViewReturns = hasPermission(user?.role || 'CASHIER', PERMISSIONS.POS_RETURNS, permissions)

  // Debounce search input
  React.useEffect(() => {
    const handle = setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 500)
    return () => clearTimeout(handle)
  }, [searchInput])

  const fetchSales = React.useCallback(async () => {
    setLoading(true)
    try {
      const query: Record<string, string | number | undefined> = { page, limit: PAGE_SIZE, totals: 1 }
      if (startDate) query.startDate = startDate
      if (endDate) query.endDate = endDate + 'T23:59:59.999Z'
      if (paymentMode !== 'ALL') query.paymentMode = paymentMode
      if (search.trim()) query.search = search.trim()
      const res = await api.get<SalesResponse>('/api/sales', { query })
      setSales(res.items || [])
      setTotal(res.total)
      if (res.stats === null || res.stats === undefined) {
        setTotalsRestricted(true)
      } else {
        setTotalsRestricted(false)
        setStats(res.stats)
      }
    } catch { } finally { setLoading(false) }
  }, [page, startDate, endDate, paymentMode, search])

  React.useEffect(() => { if (canView) fetchSales() }, [fetchSales, canView])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  function exportCSV() {
    const headers = ['Invoice', 'Date', 'Customer', 'Cashier', 'Items', 'Subtotal', 'Discount', 'Total', 'Payment', 'Status']
    const rows = sales.map(s => [
      s.invoiceNumber, new Date(s.createdAt).toISOString(), s.customerName || 'Walk-in',
      s.cashierName || '', s.items?.length || 0, s.subtotal?.toFixed(2), s.discount?.toFixed(2),
      s.total?.toFixed(2), s.paymentMode, s.status,
    ])
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `grox-sales-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${rows.length} sale(s)`)
  }

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">You don't have permission to view sales history.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Summary cards — server-side stats, permission-gated */}
      {canViewTotals && !totalsRestricted ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { label: 'Total Sales', value: formatNGN(stats.totalSales), icon: TrendingUp, color: 'text-emerald-500' },
            { label: 'Transactions', value: formatNumber(stats.totalTransactions), icon: Receipt, color: 'text-violet-500' },
            { label: 'Avg. Order', value: formatNGN(stats.avgOrder), icon: Wallet, color: 'text-blue-500' },
            { label: 'Items Sold', value: formatNumber(stats.totalItemsSold), icon: Package2, color: 'text-amber-500' },
            { label: 'Total Cost', value: formatNGN(stats.totalCost || 0), icon: TrendingDown, color: 'text-rose-500' },
            { label: 'Total Profit', value: formatNGN(stats.totalProfit || 0), icon: DollarSign, color: 'text-emerald-500' },
          ].map((kpi, i) => (
            <motion.div key={kpi.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <Card>
                <CardContent className="p-5">
                  <div className="flex items-start justify-between mb-3">
                    <div className={`rounded-lg bg-accent p-2 ${kpi.color}`}><kpi.icon className="h-4 w-4" /></div>
                  </div>
                  <div className="text-2xl font-bold tracking-tight">{kpi.value}</div>
                  <div className="text-xs text-muted-foreground mt-1">{kpi.label}</div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Lock className="h-3.5 w-3.5" />
            Sales totals are hidden for your role. The owner can grant access with “Sales History Totals” in Roles &amp; Permissions.
          </CardContent>
        </Card>
      )}

      {/* Filters */}


      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
            <div className="flex-1 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">Start date</label>
                <div className="relative">
                  <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input type="date" value={startDate} onChange={e => { setStartDate(e.target.value); setPage(1) }} className="pl-8 h-9 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">End date</label>
                <div className="relative">
                  <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input type="date" value={endDate} onChange={e => { setEndDate(e.target.value); setPage(1) }} className="pl-8 h-9 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">Payment</label>
                <Select value={paymentMode} onValueChange={v => { setPaymentMode(v); setPage(1) }}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All modes</SelectItem>
                    <SelectItem value="CASH">Cash</SelectItem>
                    <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                    <SelectItem value="POS">POS</SelectItem>
                    <SelectItem value="CREDIT">Credit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">Search</label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="Invoice / customer / cashier" className="pl-8 h-9 text-sm" />
                </div>
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button variant="outline" size="sm" onClick={fetchSales}><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
              <Button variant="outline" size="sm" onClick={exportCSV} disabled={sales.length === 0}><Download className="h-3.5 w-3.5" /> CSV</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Sales table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" /> Sales History
              <Badge variant="secondary" className="text-[10px] font-mono">{total} total</Badge>
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12 rounded-md" />)}</div>
          ) : sales.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground">
              <ReceiptIcon className="h-10 w-10 mb-2 opacity-40" /> No sales match your filters.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Date &amp; Time</TableHead>
                  <TableHead className="hidden md:table-cell">Customer</TableHead>
                  <TableHead className="hidden lg:table-cell">Cashier</TableHead>
                  <TableHead className="text-center hidden sm:table-cell">Items</TableHead>
                  <TableHead className="text-right hidden lg:table-cell">Cost</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right hidden lg:table-cell">Profit</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">View</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sales.map((s, i) => {
                  const PayIcon = PAYMENT_ICONS[s.paymentMode] || Banknote
                  const statusColor = STATUS_COLORS[s.status] || STATUS_COLORS[(s.status || '').toLowerCase()] || ''
                  return (
                    <motion.tr key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.2) }}
                      className="cursor-pointer hover:bg-accent/40" onClick={() => setSelectedSale(s)}>
                      <TableCell className="font-mono text-xs text-primary">{s.invoiceNumber}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{formatDateTime(s.createdAt)}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm">{s.customerName || 'Walk-in'}</TableCell>
                      <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">{s.cashierName || '—'}</TableCell>
                      <TableCell className="text-center hidden sm:table-cell"><Badge variant="outline" className="text-[10px]">{s.items?.length || 0}</Badge></TableCell>
                      <TableCell className="text-right hidden lg:table-cell text-xs text-rose-500/80">{formatNGN(s.cost || 0)}</TableCell>
                      <TableCell className="text-right font-semibold">{formatNGN(s.total)}</TableCell>
                      <TableCell className={`text-right hidden lg:table-cell text-xs font-medium ${(s.profit || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{formatNGN(s.profit || 0)}</TableCell>
                      <TableCell><div className="flex items-center gap-1"><PayIcon className="h-3 w-3 text-muted-foreground" /><span className="text-xs">{s.paymentMode}</span></div></TableCell>
                      <TableCell><Badge variant="outline" className={`text-[10px] ${statusColor}`}>{(s.status || '').replace(/_/g, ' ')}</Badge></TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={e => { e.stopPropagation(); setSelectedSale(s) }}>
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </motion.tr>
                  )
                })}
              </TableBody>
            </Table>
          )}

          {total > PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
              <div className="text-xs text-muted-foreground">
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
              </div>
              <div className="flex gap-1">
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-3.5 w-3.5" /></Button>
                <div className="flex items-center px-2 text-xs">{page} / {totalPages}</div>
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={page >= totalPages} onClick={() => setPage(page + 1)}><ChevronRight className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detail drawer */}
      <Sheet open={!!selectedSale} onOpenChange={o => !o && setSelectedSale(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {selectedSale && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <ReceiptIcon className="h-4 w-4" /> {selectedSale.invoiceNumber}
                </SheetTitle>
                <SheetDescription>{formatDateTime(selectedSale.createdAt)}</SheetDescription>
              </SheetHeader>

              <div className="px-4 pb-6 space-y-4">
                {/* Meta grid */}
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg border border-border/40 p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">Customer</div>
                    <div className="font-medium">{selectedSale.customerName || 'Walk-in'}</div>
                  </div>
                  <div className="rounded-lg border border-border/40 p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">Cashier</div>
                    <div className="font-medium">{selectedSale.cashierName || '—'}</div>
                  </div>
                  <div className="rounded-lg border border-border/40 p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">Payment</div>
                    <div className="font-medium">{selectedSale.paymentMode}</div>
                  </div>
                  <div className="rounded-lg border border-border/40 p-2.5">
                    <div className="text-[10px] uppercase text-muted-foreground">Status</div>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[selectedSale.status] || STATUS_COLORS[(selectedSale.status || '').toLowerCase()] || ''}`}>
                      {(selectedSale.status || '').replace(/_/g, ' ')}
                    </Badge>
                  </div>
                </div>

                {/* Items */}
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
                    Items ({selectedSale.items?.length || 0})
                  </div>
                  <div className="space-y-2">
                    {selectedSale.items && selectedSale.items.length > 0 ? (
                      selectedSale.items.map((it, idx) => {
                        const Icon = getProductIcon(it.productName || '')
                        return (
                          <div key={idx} className="flex items-center gap-3 rounded-lg border border-border/40 p-2.5 hover:bg-accent/30 transition-colors">
                            <div className="h-9 w-9 rounded-lg bg-accent flex items-center justify-center shrink-0">
                              <Icon className="h-4 w-4 text-primary" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium truncate">{it.productName || 'Unknown'}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">{it.sku || '—'}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs text-muted-foreground">{it.quantity} × {formatNGN(it.price)}</div>
                              {it.type === 'WHOLESALE' && <div className="text-[10px] text-emerald-500">Wholesale ({it.packCount} packs)</div>}
                              <div className="text-sm font-semibold">{formatNGN(it.subtotal)}</div>
                            </div>
                          </div>
                        )
                      })
                    ) : (
                      <div className="text-center py-4 text-sm text-muted-foreground">No items found</div>
                    )}
                  </div>
                </div>

                <Separator />

                {/* Totals */}
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{formatNGN(selectedSale.subtotal)}</span></div>
                  {selectedSale.discount > 0 && <div className="flex justify-between text-rose-500"><span>Discount</span><span>-{formatNGN(selectedSale.discount)}</span></div>}
                  <div className="flex justify-between pt-1 border-t border-border/40"><span className="text-muted-foreground">Cost (COGS)</span><span className="text-rose-500">{formatNGN(selectedSale.cost || 0)}</span></div>
                  <div className="flex justify-between text-base font-bold pt-1 border-t border-border/40"><span>Total</span><span className="text-primary">{formatNGN(selectedSale.total)}</span></div>
                  <div className="flex justify-between text-base font-bold pt-1"><span className={(selectedSale.profit || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}>Profit</span><span className={(selectedSale.profit || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'}>{formatNGN(selectedSale.profit || 0)}</span></div>
                </div>

                {selectedSale.note && (
                  <div className="rounded-md bg-muted/40 p-3 text-xs">
                    <div className="text-[10px] uppercase text-muted-foreground mb-1">Note</div>
                    {selectedSale.note}
                  </div>
                )}

                {/* Actions */}
                <div className="flex gap-2 pt-2">
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => { useAppStore.setState({ activeView: 'receipt' }); setSelectedSale(null) }}>
                    <ReceiptIcon className="h-3.5 w-3.5" /> Print receipt
                  </Button>
                  {canViewReturns && <Button variant="outline" size="sm" className="flex-1" onClick={() => setActiveView('returns')}>Process return</Button>}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}