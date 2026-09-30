// Grox Supermarket — Reports view
// Tabs: Sales | Top Products | Revenue Analytics | Inventory Valuation
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  BarChart3, Download, FileSpreadsheet, TrendingUp, TrendingDown,
  Package, DollarSign, Wallet, Percent, AlertCircle, Loader2,
  Calendar, Crown, Boxes, ShoppingCart, Undo2, ChevronLeft, ChevronRight, ArrowUp, ArrowDown,
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, BarChart, Bar, Cell,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNGNCompact, formatDate, formatNumber,
  PERMISSIONS, hasPermission,
} from '@/lib/constants'
import type { PaymentMode, SaleStatus } from '@/lib/types'

interface SaleRow {
  id: string
  invoiceNumber: string
  items: Array<{ productName: string; quantity: number; price: number; subtotal: number; type: string; packCount?: number }>
  subtotal: number
  discount: number
  total: number
  paymentMode: PaymentMode
  customerName: string | null
  cashierName: string | null
  status: SaleStatus
  createdAt: string
}

interface TopProductRow {
  productId: string
  productName: string
  totalQuantity: number
  totalRevenue: number
  transactionCount: number
}

interface RevenueMetrics {
  metrics: Array<{ metric: string; value: number }>
  daily: Array<{ date: string; sales: number; returns: number; profit: number }>
}

interface InventoryValuation {
  totalStockValue: number
  totalRetailValue: number
  potentialProfit: number
  lowStockItems: number
  totalSku: number
}

interface ReportsViewProps {
  initialTab?: string
}

export function ReportsView({ initialTab }: ReportsViewProps) {
  const { user } = useAuth()
  const canSales = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_SALES)
  const canRevenue = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_REVENUE)
  const canInventory = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_INVENTORY)
  const canTopProducts = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_TOP_PRODUCTS)

  const [tab, setTab] = React.useState(initialTab || 'sales')

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <BarChart3 className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Reports</h2>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap h-auto">
          {canSales && <TabsTrigger value="sales"><ShoppingCart className="h-3.5 w-3.5" /> Sales Report</TabsTrigger>}
          {canTopProducts && <TabsTrigger value="top"><Crown className="h-3.5 w-3.5" /> Top Products</TabsTrigger>}
          {canRevenue && <TabsTrigger value="revenue"><TrendingUp className="h-3.5 w-3.5" /> Revenue</TabsTrigger>}
          {canInventory && <TabsTrigger value="inventory"><Boxes className="h-3.5 w-3.5" /> Inventory Valuation</TabsTrigger>}
        </TabsList>

        {canSales && (
          <TabsContent value="sales"><SalesReportTab /></TabsContent>
        )}
        {canTopProducts && (
          <TabsContent value="top"><TopProductsTab /></TabsContent>
        )}
        {canRevenue && (
          <TabsContent value="revenue"><RevenueTab /></TabsContent>
        )}
        {canInventory && (
          <TabsContent value="inventory"><InventoryValuationTab /></TabsContent>
        )}
      </Tabs>
    </div>
  )
}

// ===== Sales Report =====
function SalesReportTab() {
  const [data, setData] = React.useState<{ totalSales: number; totalTransactions: number; averageOrderValue: number; items: SaleRow[] } | null>(null)
  const [loading, setLoading] = React.useState(true)
  // Default startDate to Nov 1, 2025 — earliest sale in the system (first day of operation)
  // so the report shows ALL sales by default, not just today's.
  const [startDate, setStartDate] = React.useState('2025-11-01')
  const [endDate, setEndDate] = React.useState('')
  const [paymentMode, setPaymentMode] = React.useState('ALL')
  // Sort + pagination state — default to OLDEST first so INV-00001 shows at top
  const [sortOrder, setSortOrder] = React.useState<'oldest' | 'newest'>('oldest')
  const [page, setPage] = React.useState(1)
  const PAGE_SIZE = 25

  const fetch = React.useCallback(() => {
    setLoading(true)
    const query: Record<string, string> = {}
    if (startDate) query.startDate = startDate
    if (endDate) query.endDate = endDate
    if (paymentMode !== 'ALL') query.paymentMode = paymentMode
    api.get<{ totalSales: number; totalTransactions: number; averageOrderValue: number; items: SaleRow[] }>('/api/reports/sales', { query })
      .then(setData)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [startDate, endDate, paymentMode])

  React.useEffect(() => { fetch() }, [fetch])

  // Reset to page 1 whenever sort order changes
  React.useEffect(() => { setPage(1) }, [sortOrder, startDate, endDate, paymentMode])

  function clearFilters() {
    setStartDate('2025-11-01')
    setEndDate('')
    setPaymentMode('ALL')
    setSortOrder('oldest')
    setPage(1)
  }

  function exportCSV() {
    if (!data) return
    const sorted = sortOrder === 'oldest'
      ? [...data.items].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      : data.items
    const headers = ['Invoice', 'Date', 'Customer', 'Cashier', 'Items', 'Subtotal', 'Discount', 'Total', 'Payment', 'Status']
    const rows = sorted.map((s) => [
      s.invoiceNumber,
      new Date(s.createdAt).toISOString(),
      s.customerName || 'Walk-in',
      s.cashierName || '',
      s.items.length,
      s.subtotal.toFixed(2),
      s.discount.toFixed(2),
      s.total.toFixed(2),
      s.paymentMode,
      s.status,
    ])
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `grox-sales-report-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${rows.length} row(s)`)
  }

  // Compute displayed rows — sort + paginate client-side
  const sortedItems = React.useMemo(() => {
    if (!data) return []
    const items = [...data.items]
    items.sort((a, b) => {
      const da = new Date(a.createdAt).getTime()
      const db2 = new Date(b.createdAt).getTime()
      return sortOrder === 'oldest' ? da - db2 : db2 - da
    })
    return items
  }, [data, sortOrder])

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageItems = sortedItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
            <div className="flex-1 grid sm:grid-cols-4 gap-3">
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Start date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 text-sm" />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">End date</Label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 text-sm" />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Payment mode</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    <SelectItem value="CASH">Cash</SelectItem>
                    <SelectItem value="MOBILE_MONEY">Mobile Money</SelectItem>
                    <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                    <SelectItem value="POS">POS</SelectItem>
                    <SelectItem value="CREDIT">Credit</SelectItem>
                    <SelectItem value="CARD">Card</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Sort order</Label>
                <Select value={sortOrder} onValueChange={(v) => setSortOrder(v as 'oldest' | 'newest')}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="oldest">Oldest first (INV-00001 → latest)</SelectItem>
                    <SelectItem value="newest">Newest first (latest → INV-00001)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Reset
              </Button>
              <Button variant="outline" size="sm" onClick={exportCSV} disabled={!data || data.items.length === 0}>
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPIs */}
      {loading ? (
        <div className="grid sm:grid-cols-3 gap-3">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      ) : data ? (
        <div className="grid sm:grid-cols-3 gap-3">
          <KpiCard icon={<DollarSign className="h-4 w-4" />} label="Total Sales" value={formatNGN(data.totalSales)} color="text-emerald-500" />
          <KpiCard icon={<ShoppingCart className="h-4 w-4" />} label="Transactions" value={formatNumber(data.totalTransactions)} color="text-violet-500" />
          <KpiCard icon={<TrendingUp className="h-4 w-4" />} label="Avg. Order" value={formatNGN(data.averageOrderValue)} color="text-amber-500" />
        </div>
      ) : null}

      {/* Sales table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Sales Detail</CardTitle>
            {data && (
              <div className="text-xs text-muted-foreground">
                Showing <span className="font-semibold text-foreground">{(currentPage - 1) * PAGE_SIZE + 1}</span>
                {' '}–{' '}
                <span className="font-semibold text-foreground">{Math.min(currentPage * PAGE_SIZE, sortedItems.length)}</span>
                {' '}of <span className="font-semibold text-foreground">{sortedItems.length.toLocaleString()}</span> sales
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-1 p-4">
              {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No sales in this period.
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="hidden md:table-cell">Customer</TableHead>
                    <TableHead className="hidden md:table-cell">Cashier</TableHead>
                    <TableHead className="text-right">Items</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageItems.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-mono text-xs">{s.invoiceNumber}</TableCell>
                      <TableCell className="text-xs">{formatDate(s.createdAt)}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm">{s.customerName || 'Walk-in'}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm">{s.cashierName || '-'}</TableCell>
                      <TableCell className="text-right text-xs">{s.items.length}</TableCell>
                      <TableCell className="text-right font-semibold">{formatNGN(s.total)}</TableCell>
                      <TableCell><Badge variant="outline" className="text-[10px]">{s.paymentMode}</Badge></TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px]">{s.status.replace(/_/g, ' ')}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {/* Pagination controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between p-4 border-t border-border/40">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Previous
                  </Button>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>Page</span>
                    <Input
                      type="number"
                      min={1}
                      max={totalPages}
                      value={currentPage}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10)
                        if (!Number.isNaN(v)) setPage(Math.min(Math.max(1, v), totalPages))
                      }}
                      className="h-8 w-16 text-center"
                    />
                    <span>of {totalPages.toLocaleString()}</span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ===== Top Products =====
function TopProductsTab() {
  const [data, setData] = React.useState<TopProductRow[]>([])
  const [loading, setLoading] = React.useState(true)
  // Default startDate to Nov 1, 2025 (earliest sale) so the report covers ALL historical data
  const [startDate, setStartDate] = React.useState('2025-11-01')
  const [endDate, setEndDate] = React.useState('')
  const [limit, setLimit] = React.useState('10')

  const fetch = React.useCallback(() => {
    setLoading(true)
    const query: Record<string, string> = { limit }
    if (startDate) query.startDate = startDate
    if (endDate) query.endDate = endDate
    api.get<TopProductRow[]>('/api/reports/top-products', { query })
      .then(setData)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [startDate, endDate, limit])

  React.useEffect(() => { fetch() }, [fetch])

  function exportCSV() {
    const headers = ['Rank', 'Product', 'Qty Sold', 'Revenue', 'Transactions']
    const rows = data.map((p, i) => [i + 1, p.productName, p.totalQuantity, p.totalRevenue.toFixed(2), p.transactionCount])
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `grox-top-products-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${rows.length} row(s)`)
  }

  function exportExcel() {
    // Build an .xlsx-compatible minimal XML Spreadsheet format (no external dep needed)
    // or fall back to CSV with .xls extension
    const headers = ['Rank', 'Product', 'Qty Sold', 'Revenue', 'Transactions']
    const rows = data.map((p, i) => [i + 1, p.productName, p.totalQuantity, p.totalRevenue.toFixed(2), p.transactionCount])
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'application/vnd.ms-excel' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `grox-top-products-${new Date().toISOString().slice(0, 10)}.xls`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Exported to Excel')
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
            <div className="flex-1 grid sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Start date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 text-sm" />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">End date</Label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 text-sm" />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Limit</Label>
                <Select value={limit} onValueChange={setLimit}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">Top 10</SelectItem>
                    <SelectItem value="25">Top 25</SelectItem>
                    <SelectItem value="50">Top 50</SelectItem>
                    <SelectItem value="100">Top 100</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={exportCSV} disabled={data.length === 0}>
                <Download className="h-3.5 w-3.5" /> CSV
              </Button>
              <Button variant="outline" size="sm" onClick={exportExcel} disabled={data.length === 0}>
                <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Top products bar chart */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Revenue by Product</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-72 rounded" />
          ) : data.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No data for this period.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={data.slice(0, 15).map((p) => ({
                name: p.productName.length > 12 ? p.productName.slice(0, 12) + '…' : p.productName,
                revenue: p.totalRevenue,
              }))} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" horizontal={false} />
                <XAxis type="number" stroke="oklch(0.65 0.015 250)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => formatNGNCompact(v).replace('₦', '')} />
                <YAxis type="category" dataKey="name" stroke="oklch(0.65 0.015 250)" fontSize={11} tickLine={false} axisLine={false} width={90} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'oklch(0.17 0.018 250)',
                    border: '1px solid oklch(0.25 0.018 250)',
                    borderRadius: '0.5rem',
                    color: 'oklch(0.95 0.005 250)',
                  }}
                  formatter={(v: number) => formatNGN(v)}
                />
                <Bar dataKey="revenue" radius={[0, 4, 4, 0]}>
                  {data.slice(0, 15).map((_, i) => (
                    <Cell key={i} fill={i === 0 ? 'oklch(0.65 0.24 295)' : 'oklch(0.6 0.18 295 / 0.5)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Top Products</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-1 p-4">
              {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}
            </div>
          ) : data.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No products to show.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">Rank</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Qty Sold</TableHead>
                  <TableHead className="text-right">Transactions</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((p, i) => (
                  <TableRow key={p.productId}>
                    <TableCell>
                      {i === 0 ? (
                        <Badge className="bg-amber-500/15 text-amber-500 border-amber-500/30">
                          <Crown className="h-3 w-3" /> #1
                        </Badge>
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground">#{i + 1}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm font-medium">{p.productName}</TableCell>
                    <TableCell className="text-right">{formatNumber(p.totalQuantity)}</TableCell>
                    <TableCell className="text-right text-sm">{p.transactionCount}</TableCell>
                    <TableCell className="text-right font-semibold text-primary">{formatNGN(p.totalRevenue)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ===== Revenue Analytics =====
function RevenueTab() {
  const [data, setData] = React.useState<RevenueMetrics | null>(null)
  const [loading, setLoading] = React.useState(true)
  // Default startDate to Nov 1, 2025 (earliest sale) so the report covers ALL historical data
  const [startDate, setStartDate] = React.useState('2025-11-01')
  const [endDate, setEndDate] = React.useState('')

  const fetch = React.useCallback(() => {
    setLoading(true)
    const query: Record<string, string> = {}
    if (startDate) query.startDate = startDate
    if (endDate) query.endDate = endDate
    api.get<RevenueMetrics>('/api/reports/revenue', { query })
      .then(setData)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [startDate, endDate])

  React.useEffect(() => { fetch() }, [fetch])

  const metricMap = React.useMemo(() => {
    const map: Record<string, number> = {}
    data?.metrics.forEach((m) => { map[m.metric] = m.value })
    return map
  }, [data])

  const chartData = React.useMemo(() => {
    if (!data) return []
    return data.daily.map((d) => ({
      date: new Date(d.date).toLocaleDateString('en-NG', { day: '2-digit', month: 'short' }),
      sales: d.sales,
      returns: d.returns,
      profit: d.profit,
    }))
  }, [data])

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
            <div className="flex-1 grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Start date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 text-sm" />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">End date</Label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 text-sm" />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* KPIs */}
      {loading ? (
        <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      ) : data ? (
        <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <KpiCard icon={<DollarSign className="h-4 w-4" />} label="Total Sales" value={formatNGNCompact(metricMap.totalSales || 0)} color="text-emerald-500" />
          <KpiCard icon={<TrendingDown className="h-4 w-4" />} label="Total Cost" value={formatNGNCompact(metricMap.totalCost || 0)} color="text-rose-500" />
          <KpiCard icon={<Undo2 className="h-4 w-4" />} label="Returns" value={formatNGNCompact(metricMap.totalReturns || 0)} color="text-amber-500" />
          <KpiCard icon={<Wallet className="h-4 w-4" />} label="Net Sales" value={formatNGNCompact(metricMap.netSales || 0)} color="text-violet-500" />
          <KpiCard icon={<TrendingUp className="h-4 w-4" />} label="Gross Profit" value={formatNGNCompact(metricMap.grossProfit || 0)} color="text-emerald-500" />
          <KpiCard icon={<Percent className="h-4 w-4" />} label="Profit Margin" value={`${((metricMap.grossProfit || 0) / Math.max(1, metricMap.netSales || 1) * 100).toFixed(1)}%`} color="text-primary" />
        </div>
      ) : null}

      {/* Daily chart */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Daily Breakdown</CardTitle>
          <CardDescription className="text-xs">Sales, returns, and profit by day</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-72 rounded" />
          ) : chartData.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No data for this period.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={320}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="revSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="oklch(0.65 0.24 295)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="oklch(0.65 0.24 295)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="revProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="oklch(0.72 0.18 162)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="oklch(0.72 0.18 162)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                <XAxis dataKey="date" stroke="oklch(0.65 0.015 250)" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="oklch(0.65 0.015 250)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => formatNGNCompact(v).replace('₦', '')} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'oklch(0.17 0.018 250)',
                    border: '1px solid oklch(0.25 0.018 250)',
                    borderRadius: '0.5rem',
                    color: 'oklch(0.95 0.005 250)',
                  }}
                  formatter={(v: number, n: string) => [formatNGN(v), n]}
                />
                <Area type="monotone" dataKey="sales" stroke="oklch(0.65 0.24 295)" strokeWidth={2.5} fill="url(#revSales)" />
                <Area type="monotone" dataKey="profit" stroke="oklch(0.72 0.18 162)" strokeWidth={2} fill="url(#revProfit)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Daily table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Daily Breakdown Table</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-1 p-4">
              {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}
            </div>
          ) : !data || data.daily.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No data for this period.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Sales</TableHead>
                  <TableHead className="text-right">Returns</TableHead>
                  <TableHead className="text-right">Profit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.daily.map((d) => (
                  <TableRow key={d.date}>
                    <TableCell className="text-sm">{formatDate(d.date)}</TableCell>
                    <TableCell className="text-right font-medium">{formatNGN(d.sales)}</TableCell>
                    <TableCell className="text-right text-rose-500">{formatNGN(d.returns)}</TableCell>
                    <TableCell className="text-right text-emerald-500 font-semibold">{formatNGN(d.profit)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

// ===== Inventory Valuation =====
function InventoryValuationTab() {
  const [data, setData] = React.useState<InventoryValuation | null>(null)
  const [stocks, setStocks] = React.useState<Array<{
    productName: string
    sku: string
    quantity: number
    costPrice: number
    sellingPrice: number
    categoryId: string | null
    minQty: number
  }>>([])
  const [categories, setCategories] = React.useState<Array<{ id: string; name: string }>>([])
  const [loading, setLoading] = React.useState(true)

  React.useEffect(() => {
    Promise.all([
      api.get<InventoryValuation>('/api/reports/inventory'),
      api.get<Array<{ productName: string; sku: string; quantity: number; costPrice: number; sellingPrice: number; categoryId: string | null; minQty: number }>>('/api/stock'),
      api.get<Array<{ id: string; name: string }>>('/api/categories'),
    ])
      .then(([d, s, c]) => { setData(d); setStocks(s); setCategories(c) })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [])

  const byCategory = React.useMemo(() => {
    const map = new Map<string, { categoryName: string; totalCost: number; totalRetail: number; quantity: number; skuCount: number }>()
    for (const s of stocks) {
      const cat = categories.find((c) => c.id === s.categoryId)
      const key = s.categoryId || 'uncategorized'
      const existing = map.get(key) || {
        categoryName: cat?.name || 'Uncategorised',
        totalCost: 0,
        totalRetail: 0,
        quantity: 0,
        skuCount: 0,
      }
      existing.totalCost += s.quantity * s.costPrice
      existing.totalRetail += s.quantity * s.sellingPrice
      existing.quantity += s.quantity
      existing.skuCount += 1
      map.set(key, existing)
    }
    return Array.from(map.values()).sort((a, b) => b.totalCost - a.totalCost)
  }, [stocks, categories])

  return (
    <div className="space-y-4">
      {/* KPIs */}
      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      ) : data ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard icon={<DollarSign className="h-4 w-4" />} label="Stock Value (cost)" value={formatNGNCompact(data.totalStockValue)} color="text-rose-500" />
          <KpiCard icon={<Wallet className="h-4 w-4" />} label="Retail Value" value={formatNGNCompact(data.totalRetailValue)} color="text-emerald-500" />
          <KpiCard icon={<TrendingUp className="h-4 w-4" />} label="Potential Profit" value={formatNGNCompact(data.potentialProfit)} color="text-violet-500" />
          <KpiCard icon={<AlertCircle className="h-4 w-4" />} label="Low Stock" value={formatNumber(data.lowStockItems)} color="text-amber-500" />
        </div>
      ) : null}

      {/* By category table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="h-4 w-4" /> By Category
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-1 p-4">
              {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}
            </div>
          ) : byCategory.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No stock data.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">SKUs</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Cost value</TableHead>
                  <TableHead className="text-right">Retail value</TableHead>
                  <TableHead className="text-right">Profit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byCategory.map((c) => (
                  <TableRow key={c.categoryName}>
                    <TableCell className="font-medium">{c.categoryName}</TableCell>
                    <TableCell className="text-right text-xs">{c.skuCount}</TableCell>
                    <TableCell className="text-right text-xs">{formatNumber(c.quantity)}</TableCell>
                    <TableCell className="text-right text-sm">{formatNGN(c.totalCost)}</TableCell>
                    <TableCell className="text-right text-sm">{formatNGN(c.totalRetail)}</TableCell>
                    <TableCell className="text-right text-sm text-emerald-500 font-semibold">{formatNGN(c.totalRetail - c.totalCost)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function KpiCard({ icon, label, value, color }: {
  icon: React.ReactNode
  label: string
  value: string
  color: string
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className={`flex items-center gap-2 ${color} mb-1`}>
          {icon}
          <span className="text-[10px] uppercase tracking-wider">{label}</span>
        </div>
        <div className="text-xl font-bold truncate">{value}</div>
      </CardContent>
    </Card>
  )
}
