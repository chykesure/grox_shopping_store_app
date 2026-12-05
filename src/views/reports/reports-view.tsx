// Grox Supermarket — Reports view
// Tabs: Sales | Top Products | Revenue Analytics | Inventory Valuation
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  BarChart3, Download, FileSpreadsheet, TrendingUp, TrendingDown,
  Package, DollarSign, Wallet, Percent, AlertCircle, Loader2,
  Calendar, CalendarDays, CalendarRange, CalendarClock, Sun, Users,
  Crown, Boxes, ShoppingCart, Undo2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ArrowUp, ArrowDown,
  Eye, Receipt as ReceiptIcon, Info, Filter, Search, Lock,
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
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNGNCompact, formatDate, formatNumber,
  PERMISSIONS, hasPermission,
} from '@/lib/constants'
import type { PaymentMode, SaleStatus, SaleItem } from '@/lib/types'

interface SaleRow {
  id: string
  invoiceNumber: string
  items: SaleItem[]
  subtotal: number
  discount: number
  total: number
  paymentMode: PaymentMode
  customerId: string | null
  customerName: string | null
  cashierId: string | null
  cashierName: string | null
  status: SaleStatus
  note: string | null
  createdAt: string
  updatedAt?: string
}

interface Summary {
  totalSales: number
  totalTransactions: number
}

interface CashierBreakdownRow {
  cashierId: string | null
  cashierName: string | null
  total: number
  count: number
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
  const { user, permissions } = useAuth()
  // Opening the Reports module at all is grantable ("Reports Module Access"
  // in Roles & Permissions → Insights — Modules). Without it the sidebar
  // hides the entry AND direct URL access lands here.
  const canOpenReports = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_MODULE_ACCESS, permissions)
  const canSales = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_SALES, permissions)
  const canRevenue = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_REVENUE, permissions)
  const canInventory = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_INVENTORY, permissions)
  const canTopProducts = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_TOP_PRODUCTS, permissions)

  const [tab, setTab] = React.useState(initialTab || 'sales')

  if (!canOpenReports) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <BarChart3 className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">You don't have permission to open the Reports module. Ask the Super Admin to grant "Reports Module Access".</p>
      </div>
    )
  }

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

// Rows-per-page choices for the sales table — the cashier picks one in the
// table footer and it is remembered across visits (localStorage).
const PAGE_SIZES = [10, 50, 100, 200, 500, 1000]
const PAGE_SIZE_KEY = 'grox-reports-page-size'

// ===== Sales Report =====
// Dashboard-style summary cards (Today / This Week / This Month / Selected
// range), a per-cashier filter + breakdown, and the PAGINATED sales table.
// Page size is user-defined (10 / 50 / 100 / 200 / 500 / 1000) and only the
// visible slice is fetched per request, so even multi-year ranges stay
// responsive. Rows come from /api/sales?rowsOnly=1&page=N&pageSize=M (light
// rows — no items JSON); the detail drawer fetches items on click from
// /api/sales/[invoiceNumber]. Card totals use ?summaryOnly=1 (fast SQL
// aggregates) and the cashier dropdown uses ?cashierBreakdown=1. The search
// box is debounced and resolved server-side, case-insensitively on both
// SQLite and PostgreSQL.
function SalesReportTab() {
  const { user, permissions } = useAuth()
  const [sales, setSales] = React.useState<SaleRow[]>([]) // current page only
  const [rowsTotal, setRowsTotal] = React.useState(0) // rows matching filters (after search)
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState<number>(() => {
    // Remember the cashier's preferred page size across visits (SSR-safe).
    if (typeof window === 'undefined') return 50
    const saved = Number(window.localStorage.getItem(PAGE_SIZE_KEY))
    return PAGE_SIZES.includes(saved) ? saved : 50
  })
  const [rangeStats, setRangeStats] = React.useState<Summary | null>(null)
  const [cardStats, setCardStats] = React.useState<{
    today: Summary | null
    week: Summary | null
    month: Summary | null
  }>({ today: null, week: null, month: null })
  const [cardsLoading, setCardsLoading] = React.useState(true)
  const [cashiers, setCashiers] = React.useState<CashierBreakdownRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [exporting, setExporting] = React.useState(false)
  const [selectedSale, setSelectedSale] = React.useState<SaleRow | null>(null)
  const [detailLoading, setDetailLoading] = React.useState(false)
  const [reloadTick, setReloadTick] = React.useState(0)

  // Filters — default to Nov 1, 2025 (earliest sale) so user sees ALL history by default
  const [startDate, setStartDate] = React.useState('2025-11-01')
  const [endDate, setEndDate] = React.useState('')
  const [paymentMode, setPaymentMode] = React.useState<string>('ALL')
  const [cashierName, setCashierName] = React.useState<string>('ALL')
  // `search` is what the user types; `appliedSearch` is the debounced copy the
  // table actually queries with — typing must not fire a request per keystroke.
  const [search, setSearch] = React.useState('')
  const [appliedSearch, setAppliedSearch] = React.useState('')

  // ---- Local-time date helpers (the API parses YYYY-MM-DD as LOCAL midnight)
  const localDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const startOfWeekMonday = (d = new Date()) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
    const day = (x.getDay() + 6) % 7 // Monday = 0 … Sunday = 6
    x.setDate(x.getDate() - day)
    return x
  }
  const now = new Date()
  const TODAY = localDateStr(now)
  const WEEK_START = localDateStr(startOfWeekMonday(now))
  const MONTH_START = localDateStr(new Date(now.getFullYear(), now.getMonth(), 1))

  // Date-range privilege: by default only the Super Admin can pick Start/End
  // dates on the Reports page ("Reports: Select Custom Date Range" in Roles
  // & Permissions). Everyone else is locked to TODAY — the date inputs are
  // hidden, the This Week / This Month / Selected Range cards are hidden,
  // and the server clamps every Reports request to today as well.
  const canPickRange = hasPermission(user?.role || 'CASHIER', PERMISSIONS.REPORTS_DATE_RANGE, permissions)
  const effectiveStart = canPickRange ? startDate : TODAY
  const effectiveEnd = canPickRange ? endDate : TODAY

  // Debounce the search box: 350ms after typing stops, apply it to the query
  // (typing must not fire a request per keystroke).
  React.useEffect(() => {
    const t = setTimeout(() => {
      setAppliedSearch(search.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(t)
  }, [search])

  // Remember the chosen page size
  React.useEffect(() => {
    try { window.localStorage.setItem(PAGE_SIZE_KEY, String(pageSize)) } catch { /* storage unavailable */ }
  }, [pageSize])

  const totalPages = Math.max(1, Math.ceil(rowsTotal / pageSize))

  // Effect A — summary cards + cashier breakdown. Cheap SQL aggregates: they
  // do NOT refetch when you flip pages. The Selected Range card uses
  // summaryOnly=1 with the SAME filters as the table (cashier included), so
  // the card total and the table always agree.
  React.useEffect(() => {
    let cancelled = false
    async function load() {
      setCardsLoading(true)
      const base: Record<string, string> = {}
      if (effectiveStart) base.startDate = effectiveStart
      if (effectiveEnd) base.endDate = effectiveEnd
      if (paymentMode && paymentMode !== 'ALL') base.paymentMode = paymentMode
      const cashierFilter = cashierName && cashierName !== 'ALL' ? { cashierName } : {}
      // Breakdown always lists every cashier, so the dropdown stays complete
      const breakdownQ: Record<string, string> = { ...base }
      delete breakdownQ.cashierName
      try {
        // Week / Month / Range aggregates are only fetched when the user may
        // pick ranges; locked users get the Today card only (the server would
        // clamp those queries to today anyway).
        const [todayRes, weekRes, monthRes, rangeRes, cashierRes] = await Promise.all([
          api.get<Summary>('/api/sales', { query: { startDate: TODAY, endDate: TODAY, summaryOnly: '1', ...cashierFilter } }),
          canPickRange
            ? api.get<Summary>('/api/sales', { query: { startDate: WEEK_START, endDate: TODAY, summaryOnly: '1', ...cashierFilter } })
            : Promise.resolve(null),
          canPickRange
            ? api.get<Summary>('/api/sales', { query: { startDate: MONTH_START, endDate: TODAY, summaryOnly: '1', ...cashierFilter } })
            : Promise.resolve(null),
          canPickRange
            ? api.get<Summary>('/api/sales', { query: { ...base, summaryOnly: '1', ...cashierFilter } })
            : Promise.resolve(null),
          api.get<{ cashiers: CashierBreakdownRow[] }>('/api/sales', { query: { ...breakdownQ, cashierBreakdown: '1' } }),
        ])
        if (cancelled) return
        setCardStats({ today: todayRes, week: weekRes, month: monthRes })
        setRangeStats(rangeRes)
        setCashiers(cashierRes.cashiers || [])
      } catch {
        // toast handled by fetcher
      } finally {
        if (!cancelled) setCardsLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [effectiveStart, effectiveEnd, paymentMode, cashierName, reloadTick, TODAY, WEEK_START, MONTH_START])

  // Effect B — the visible page of rows only. Filters (dates / payment /
  // cashier / search) and page size always reset the page to 1, so a change
  // here is a real page fetch. The cashier filter is applied to the TABLE too
  // (it used to only affect the summary cards).
  React.useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const q: Record<string, string> = { rowsOnly: '1', page: String(page), pageSize: String(pageSize) }
      if (effectiveStart) q.startDate = effectiveStart
      if (effectiveEnd) q.endDate = effectiveEnd
      if (paymentMode && paymentMode !== 'ALL') q.paymentMode = paymentMode
      if (cashierName && cashierName !== 'ALL') q.cashierName = cashierName
      if (appliedSearch) q.search = appliedSearch
      try {
        const res = await api.get<{ items: SaleRow[]; total: number; page: number; pageSize: number }>('/api/sales', { query: q })
        if (cancelled) return
        // If the data shrank under us (a return/void), the current page may
        // now be past the end — snap back to page 1 instead of showing empty.
        if ((res.items || []).length === 0 && (res.total || 0) > 0 && page > 1) {
          setPage(1)
          return
        }
        setSales(res.items || [])
        setRowsTotal(res.total || 0)
      } catch {
        // toast handled by fetcher
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [effectiveStart, effectiveEnd, paymentMode, cashierName, appliedSearch, page, pageSize, reloadTick])

  // Card labels show which cashier the numbers belong to
  const cashierSuffix = cashierName && cashierName !== 'ALL' ? ` · ${cashierName}` : ''

  // Open the detail drawer: row data shows instantly, items are fetched on demand
  async function openSale(s: SaleRow) {
    setSelectedSale(s)
    setDetailLoading(true)
    try {
      const full = await api.get<SaleRow>(`/api/sales/${encodeURIComponent(s.invoiceNumber)}`)
      setSelectedSale(full)
    } catch {
      // keep the row-level data in the drawer
    } finally {
      setDetailLoading(false)
    }
  }

  // Export EVERY sale matching the current filters + search — not just the
  // visible page. One extra request with a big page size: rows are light (no
  // items JSON), so even the full 20k-row history is a quick one-off fetch.
  async function exportCSV() {
    setExporting(true)
    try {
      const q: Record<string, string> = { rowsOnly: '1', page: '1', pageSize: '50000' }
      if (effectiveStart) q.startDate = effectiveStart
      if (effectiveEnd) q.endDate = effectiveEnd
      if (paymentMode && paymentMode !== 'ALL') q.paymentMode = paymentMode
      if (cashierName && cashierName !== 'ALL') q.cashierName = cashierName
      if (appliedSearch) q.search = appliedSearch
      const res = await api.get<{ items: SaleRow[] }>('/api/sales', { query: q })
      const all = res.items || []
      const headers = ['Invoice', 'Date', 'Customer', 'Cashier', 'Subtotal', 'Discount', 'Total', 'Payment', 'Status']
      const rows = all.map((s) => [
        s.invoiceNumber,
        new Date(s.createdAt).toISOString(),
        s.customerName || 'Walk-in',
        s.cashierName || '',
        s.subtotal.toFixed(2),
        s.discount.toFixed(2),
        s.total.toFixed(2),
        s.paymentMode,
        s.status,
      ])
      const csv = [headers, ...rows]
        .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
        .join('\n')
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `grox-sales-report-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success(`Exported ${rows.length} sale(s) to CSV`)
    } catch {
      // fetcher toasts the error
    } finally {
      setExporting(false)
    }
  }

  const STATUS_COLORS: Record<string, string> = {
    COMPLETED: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    CANCELLED: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    PENDING: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    PARTIALLY_RETURNED: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    FULLY_REFUNDED: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
            <div className="flex-1 grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
              {canPickRange ? (
                <>
                  <div>
                    <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Start date</Label>
                    <Input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setPage(1) }} className="h-9 text-sm" />
                  </div>
                  <div>
                    <Label className="text-[10px] uppercase text-muted-foreground block mb-1">End date</Label>
                    <Input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setPage(1) }} className="h-9 text-sm" />
                  </div>
                </>
              ) : (
                <div className="sm:col-span-2">
                  <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Date range</Label>
                  <div className="flex items-center gap-2 h-9 rounded-md border border-dashed border-border/60 px-3 text-sm text-muted-foreground">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>Today only — custom date ranges are limited to the Super Admin</span>
                  </div>
                </div>
              )}
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Payment mode</Label>
                <Select value={paymentMode} onValueChange={(v) => { setPaymentMode(v); setPage(1) }}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All modes</SelectItem>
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
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Cashier</Label>
                <Select value={cashierName} onValueChange={(v) => { setCashierName(v); setPage(1) }}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All cashiers</SelectItem>
                    {cashiers.map((c) => {
                      const name = c.cashierName || 'Unknown'
                      return <SelectItem key={`${c.cashierId || 'x'}-${name}`} value={name}>{name}</SelectItem>
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-[10px] uppercase text-muted-foreground block mb-1">Search</Label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Invoice / customer / cashier"
                    className="pl-8 h-9 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => { setPage(1); setReloadTick((t) => t + 1) }}>
                <Filter className="h-3.5 w-3.5" /> Refresh
              </Button>
              <Button variant="outline" size="sm" onClick={exportCSV} disabled={rowsTotal === 0 || exporting}>
                {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Export CSV
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Summary cards — same style as the dashboard KPI cards. Users
          without the date-range privilege see the Today card only. */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cardsLoading && [...Array(canPickRange ? 4 : 1)].map((_, i) => <Skeleton key={`card-sk-${i}`} className="h-[118px] rounded-xl" />)}
        {!cardsLoading && (canPickRange ? [
          { label: `Today${cashierSuffix}`, value: cardStats.today?.totalSales ?? 0, sub: `${cardStats.today?.totalTransactions ?? 0} transactions`, icon: Sun, color: 'text-amber-500' },
          { label: `This Week${cashierSuffix}`, value: cardStats.week?.totalSales ?? 0, sub: `from ${WEEK_START} · ${cardStats.week?.totalTransactions ?? 0} transactions`, icon: CalendarDays, color: 'text-blue-500' },
          { label: `This Month${cashierSuffix}`, value: cardStats.month?.totalSales ?? 0, sub: `from ${MONTH_START} · ${cardStats.month?.totalTransactions ?? 0} transactions`, icon: CalendarRange, color: 'text-violet-500' },
          { label: `Selected Range${cashierSuffix}`, value: rangeStats?.totalSales ?? 0, sub: `${rangeStats?.totalTransactions ?? 0} transactions · ${startDate || 'start'} → ${endDate || 'today'}`, icon: CalendarClock, color: 'text-emerald-500' },
        ] : [
          { label: `Today${cashierSuffix}`, value: cardStats.today?.totalSales ?? 0, sub: `${cardStats.today?.totalTransactions ?? 0} transactions`, icon: Sun, color: 'text-amber-500' },
        ]).map((c, i) => (
          <motion.div key={c.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Card>
              <CardContent className="p-5">
                <div className={c.color}><c.icon className="h-5 w-5" /></div>
                <div className="text-lg lg:text-xl font-bold tracking-tight mt-3">{formatNGN(c.value)}</div>
                <div className="text-xs text-muted-foreground mt-1">{c.label}</div>
                <div className="text-[10px] text-muted-foreground/70 mt-0.5">{c.sub}</div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Sales by cashier for the selected range — click a name to filter */}
      {cashiers.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4" /> Sales by cashier
              <span className="text-xs font-normal text-muted-foreground">
                ({effectiveStart || 'start'} → {effectiveEnd || 'today'}) — click a name to filter
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {cashiers.map((c) => {
                const name = c.cashierName || 'Unknown'
                const active = cashierName === name
                return (
                  <button
                    key={`${c.cashierId || 'x'}-${name}`}
                    onClick={() => setCashierName(active ? 'ALL' : name)}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${active ? 'border-primary/50 bg-primary/10' : 'border-border/40 hover:bg-accent/40'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate">{name}</span>
                      <span className="text-sm font-semibold text-primary">{formatNGNCompact(c.total)}</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">{c.count} sale(s)</div>
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" /> Sales
              <Badge variant="secondary" className="text-[10px] font-mono">
                {rowsTotal === 0
                  ? '0 sales'
                  : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, rowsTotal)} of ${formatNumber(rowsTotal)}`}
              </Badge>
              <Badge
                variant="secondary"
                className="text-[10px] font-mono text-primary"
                title="Total for the selected range and filters (before text search)"
              >
                {formatNGN((canPickRange ? rangeStats?.totalSales : cardStats.today?.totalSales) ?? 0)}
              </Badge>
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12 rounded-md" />)}
            </div>
          ) : sales.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground">
              <ReceiptIcon className="h-10 w-10 mb-2 opacity-40" />
              No sales match your filters.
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
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((s, i) => (
                    <motion.tr
                      key={s.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(i * 0.02, 0.2) }}
                      className="cursor-pointer hover:bg-accent/40"
                      onClick={() => openSale(s)}
                    >
                      <TableCell className="font-mono text-xs">{s.invoiceNumber}</TableCell>
                      <TableCell className="text-xs">{formatDate(s.createdAt)}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm">{s.customerName || 'Walk-in'}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm">{s.cashierName || '-'}</TableCell>
                      <TableCell className="text-right font-semibold">{formatNGN(s.total)}</TableCell>
                      <TableCell><Badge variant="outline" className="text-[10px]">{s.paymentMode}</Badge></TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[s.status] || ''}`}>
                          {s.status.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                    </motion.tr>
                  ))}
                </TableBody>
              </Table>

              {/* Pagination — user-defined page size keeps the page fast:
                  only the visible slice is ever rendered or fetched. */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-border/40 text-xs text-muted-foreground">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="whitespace-nowrap">Rows per page</span>
                  <Select
                    value={String(pageSize)}
                    onValueChange={(v) => { setPageSize(Number(v)); setPage(1) }}
                  >
                    <SelectTrigger className="h-7 w-[74px] text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PAGE_SIZES.map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <span>
                    Showing <span className="font-medium text-foreground">{rowsTotal === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, rowsTotal)}</span> of {formatNumber(rowsTotal)} sale(s)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="mr-2 hidden md:inline">Page total: <span className="font-medium text-foreground">{formatNGN(sales.reduce((a, s) => a + s.total, 0))}</span></span>
                  <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page <= 1 || loading} onClick={() => setPage(1)} title="First page">
                    <ChevronsLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))} title="Previous page">
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <span className="px-1 font-medium text-foreground whitespace-nowrap">Page {page} of {totalPages}</span>
                  <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page >= totalPages || loading} onClick={() => setPage((p) => p + 1)} title="Next page">
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page >= totalPages || loading} onClick={() => setPage(totalPages)} title="Last page">
                    <ChevronsRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Detail drawer — VERBATIM COPY of the Sales History drawer pattern.
          Whatever product names Sales History shows, this drawer shows too. */}
      <Sheet open={!!selectedSale} onOpenChange={(o) => !o && setSelectedSale(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {selectedSale && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <ReceiptIcon className="h-4 w-4" />
                  {selectedSale.invoiceNumber}
                </SheetTitle>
                <SheetDescription>
                  {formatDate(selectedSale.createdAt)}
                </SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-6 space-y-4">
                {/* Meta */}
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Customer</div>
                    <div className="font-medium">{selectedSale.customerName || 'Walk-in'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Cashier</div>
                    <div className="font-medium">{selectedSale.cashierName || '-'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Payment</div>
                    <div className="font-medium">{selectedSale.paymentMode}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Status</div>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_COLORS[selectedSale.status] || ''}`}>
                      {selectedSale.status.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                </div>

                {/* Items — fetched on demand when the drawer opens */}
                <div>
                  <div className="text-[10px] uppercase text-muted-foreground mb-2">Items</div>
                  {detailLoading ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-3">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading items…
                    </div>
                  ) : !selectedSale.items || selectedSale.items.length === 0 ? (
                    <div className="text-xs text-muted-foreground py-3">No item details recorded for this sale.</div>
                  ) : (
                    <div className="rounded-md border border-border/40 overflow-hidden">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Product</TableHead>
                            <TableHead className="text-right">Qty</TableHead>
                            <TableHead className="text-right">Price</TableHead>
                            <TableHead className="text-right">Subtotal</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {selectedSale.items.map((it, idx) => (
                            <TableRow key={idx}>
                              <TableCell>
                                <div className="text-sm">{it.productName}</div>
                                <div className="text-[10px] text-muted-foreground font-mono">{it.sku}</div>
                              </TableCell>
                              <TableCell className="text-right">
                                {it.type === 'WHOLESALE' && it.packCount
                                  ? `${it.packCount}×${(it.quantity / it.packCount).toFixed(0)}`
                                  : it.quantity}
                              </TableCell>
                              <TableCell className="text-right">{formatNGN(it.price)}</TableCell>
                              <TableCell className="text-right font-medium">{formatNGN(it.subtotal)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>

                {/* Totals */}
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>{formatNGN(selectedSale.subtotal)}</span>
                  </div>
                  {selectedSale.discount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Discount</span>
                      <span>-{formatNGN(selectedSale.discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold pt-1">
                    <span>Total</span>
                    <span className="text-primary">{formatNGN(selectedSale.total)}</span>
                  </div>
                </div>

                {selectedSale.note && (
                  <div className="rounded-md bg-muted/40 p-3 text-xs">
                    <div className="text-[10px] uppercase text-muted-foreground mb-1">Note</div>
                    {selectedSale.note}
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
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

  // Summary stats for the KPI row
  const stats = React.useMemo(() => {
    if (data.length === 0) return { totalProducts: 0, totalQty: 0, totalRevenue: 0, avgRevPerProduct: 0 }
    const totalQty = data.reduce((s, p) => s + p.totalQuantity, 0)
    const totalRevenue = data.reduce((s, p) => s + p.totalRevenue, 0)
    return {
      totalProducts: data.length,
      totalQty,
      totalRevenue,
      avgRevPerProduct: data.length > 0 ? totalRevenue / data.length : 0,
    }
  }, [data])

  // Sorted views for the two charts
  const byQuantity = React.useMemo(() => {
    return [...data].sort((a, b) => b.totalQuantity - a.totalQuantity).slice(0, 15)
  }, [data])
  const byRevenue = React.useMemo(() => {
    return [...data].sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, 15)
  }, [data])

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
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10">
            <Crown className="h-4 w-4 text-amber-500" />
          </div>
          <div>
            <h3 className="text-base font-semibold tracking-tight">Top Products</h3>
            <p className="text-[11px] text-muted-foreground">Best-selling products by quantity and revenue</p>
          </div>
        </div>
        {!loading && data.length > 0 && (
          <Badge variant="secondary" className="text-[10px] font-mono">
            {stats.totalProducts} products · {formatNumber(stats.totalQty)} units · {formatNGNCompact(stats.totalRevenue)}
          </Badge>
        )}
      </div>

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

      {/* KPI summary cards */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      ) : data.length > 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard icon={<Package className="h-4 w-4" />} label="Products" value={formatNumber(stats.totalProducts)} color="text-violet-500" />
          <KpiCard icon={<TrendingUp className="h-4 w-4" />} label="Units Sold" value={formatNumber(stats.totalQty)} color="text-emerald-500" />
          <KpiCard icon={<DollarSign className="h-4 w-4" />} label="Total Revenue" value={formatNGNCompact(stats.totalRevenue)} color="text-amber-500" />
          <KpiCard icon={<Percent className="h-4 w-4" />} label="Avg / Product" value={formatNGNCompact(stats.avgRevPerProduct)} color="text-primary" />
        </div>
      ) : null}

      {/* Two crypto-style area charts side-by-side (stacked on mobile) */}
      <div className="grid lg:grid-cols-2 gap-4">
        {/* Chart 1: Quantity Sold (crypto-style area chart with gradient fill) */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-violet-500" />
                  Quantity Sold
                </CardTitle>
                <CardDescription className="text-xs">Top 15 products by units sold</CardDescription>
              </div>
              <Badge variant="outline" className="text-[10px] font-mono border-violet-500/30 text-violet-500">
                QTY
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-72 rounded" />
            ) : byQuantity.length === 0 ? (
              <div className="text-center py-12 text-sm text-muted-foreground">
                No data for this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart
                  data={byQuantity.map((p, i) => ({
                    name: p.productName.length > 10 ? `${i + 1}. ${p.productName.slice(0, 10)}…` : `${i + 1}. ${p.productName}`,
                    quantity: p.totalQuantity,
                    fullName: p.productName,
                  }))}
                  margin={{ top: 10, right: 10, left: -10, bottom: 60 }}
                >
                  <defs>
                    <linearGradient id="qtyGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="oklch(0.65 0.24 295)" stopOpacity={0.5} />
                      <stop offset="50%" stopColor="oklch(0.65 0.24 295)" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="oklch(0.65 0.24 295)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.08)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="oklch(0.65 0.015 250)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    angle={-35}
                    textAnchor="end"
                    height={70}
                    interval={0}
                  />
                  <YAxis
                    stroke="oklch(0.65 0.015 250)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatNumber(v)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'oklch(0.17 0.018 250)',
                      border: '1px solid oklch(0.25 0.018 250)',
                      borderRadius: '0.5rem',
                      color: 'oklch(0.95 0.005 250)',
                      fontSize: '12px',
                    }}
                    formatter={(v: number, _n: string, props: any) => [formatNumber(v) + ' units', props?.payload?.fullName || 'Qty Sold']}
                    labelFormatter={(_label: any, payload: any) => payload?.[0]?.payload?.fullName || _label}
                  />
                  <Area
                    type="monotone"
                    dataKey="quantity"
                    stroke="oklch(0.65 0.24 295)"
                    strokeWidth={2.5}
                    fill="url(#qtyGradient)"
                    dot={{ r: 3, fill: 'oklch(0.65 0.24 295)', stroke: 'oklch(0.17 0.018 250)', strokeWidth: 1.5 }}
                    activeDot={{ r: 5, fill: 'oklch(0.7 0.24 295)', stroke: 'oklch(0.17 0.018 250)', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Chart 2: Revenue (crypto-style area chart with green gradient) */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-emerald-500" />
                  Revenue Generated
                </CardTitle>
                <CardDescription className="text-xs">Top 15 products by revenue</CardDescription>
              </div>
              <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/30 text-emerald-500">
                NGN
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-72 rounded" />
            ) : byRevenue.length === 0 ? (
              <div className="text-center py-12 text-sm text-muted-foreground">
                No data for this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart
                  data={byRevenue.map((p, i) => ({
                    name: p.productName.length > 10 ? `${i + 1}. ${p.productName.slice(0, 10)}…` : `${i + 1}. ${p.productName}`,
                    revenue: p.totalRevenue,
                    fullName: p.productName,
                  }))}
                  margin={{ top: 10, right: 10, left: -10, bottom: 60 }}
                >
                  <defs>
                    <linearGradient id="revGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="oklch(0.72 0.18 162)" stopOpacity={0.5} />
                      <stop offset="50%" stopColor="oklch(0.72 0.18 162)" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="oklch(0.72 0.18 162)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.08)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="oklch(0.65 0.015 250)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    angle={-35}
                    textAnchor="end"
                    height={70}
                    interval={0}
                  />
                  <YAxis
                    stroke="oklch(0.65 0.015 250)"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatNGNCompact(v).replace('₦', '')}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'oklch(0.17 0.018 250)',
                      border: '1px solid oklch(0.25 0.018 250)',
                      borderRadius: '0.5rem',
                      color: 'oklch(0.95 0.005 250)',
                      fontSize: '12px',
                    }}
                    formatter={(v: number, _n: string, props: any) => [formatNGN(v), props?.payload?.fullName || 'Revenue']}
                    labelFormatter={(_label: any, payload: any) => payload?.[0]?.payload?.fullName || _label}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="oklch(0.72 0.18 162)"
                    strokeWidth={2.5}
                    fill="url(#revGradient)"
                    dot={{ r: 3, fill: 'oklch(0.72 0.18 162)', stroke: 'oklch(0.17 0.018 250)', strokeWidth: 1.5 }}
                    activeDot={{ r: 5, fill: 'oklch(0.78 0.18 162)', stroke: 'oklch(0.17 0.018 250)', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Crown className="h-4 w-4 text-amber-500" />
            Top Products Ranking
          </CardTitle>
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
                  <TableRow key={p.productId || `rank-${i}`} className={i < 3 ? 'bg-muted/20' : ''}>
                    <TableCell>
                      {i === 0 ? (
                        <Badge className="bg-amber-500/15 text-amber-500 border-amber-500/30">
                          <Crown className="h-3 w-3" /> #1
                        </Badge>
                      ) : i === 1 ? (
                        <Badge className="bg-slate-400/15 text-slate-300 border-slate-400/30">
                          #2
                        </Badge>
                      ) : i === 2 ? (
                        <Badge className="bg-orange-700/15 text-orange-500 border-orange-700/30">
                          #3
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
// ===== Revenue Analytics =====
function RevenueTab() {
  const [data, setData] = React.useState<RevenueMetrics | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [startDate, setStartDate] = React.useState('2025-11-01')
  const [endDate, setEndDate] = React.useState('')
  const [page, setPage] = React.useState(1)
  const PAGE_SIZE = 20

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

  // Quick filter buttons
  function setQuickFilter(period: string) {
    const now = new Date()

    // Helper: local date as YYYY-MM-DD
    const localStr = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

    let start = ''
    let end = ''

    switch (period) {
      case 'today':
        // Today only
        start = localStr(now)
        break

      case 'week':
        // This week — Monday to now
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
        const dayOfWeek = (monday.getDay() + 6) % 7  // Monday = 0, Sunday = 6
        monday.setDate(monday.getDate() - dayOfWeek)
        start = localStr(monday)
        break

      case 'month':
        // This month — 1st to now
        const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
        start = localStr(firstOfMonth)
        break

      case '2months':
        // Last 2 months — 1st of previous month to now
        const twoMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        start = localStr(twoMonthsAgo)
        break
    }

    setStartDate(start)
    setEndDate(end)
    setPage(1)
  }

  // Check which quick filter is active
  const activeFilter = React.useMemo(() => {
    const now = new Date()
    const localStr = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

    const today = localStr(now)
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const dayOfWeek = (monday.getDay() + 6) % 7
    monday.setDate(monday.getDate() - dayOfWeek)
    const weekStart = localStr(monday)

    const monthStart = localStr(new Date(now.getFullYear(), now.getMonth(), 1))
    const twoMonthsStart = localStr(new Date(now.getFullYear(), now.getMonth() - 1, 1))

    if (startDate === today && endDate === '') return 'today'
    if (startDate === weekStart && endDate === '') return 'week'
    if (startDate === monthStart && endDate === '') return 'month'
    if (startDate === twoMonthsStart && endDate === '') return '2months'
    return ''
  }, [startDate, endDate])

  const metricMap = React.useMemo(() => {
    const map: Record<string, number> = {}
    const metrics = data?.metrics || []
    metrics.forEach((m) => { map[m.metric] = m.value })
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

  // Reset to page 1 when date range changes
  React.useEffect(() => { setPage(1) }, [startDate, endDate])

  // Paginate the daily data
  const dailyData = data?.daily || []
  const totalPages = Math.max(1, Math.ceil(dailyData.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageData = dailyData.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  return (
    <div className="space-y-4">
      {/* Quick filter buttons */}
      <div className="flex flex-wrap gap-2">
        {[
          { value: 'today', label: 'Today' },
          { value: 'week', label: 'This Week' },
          { value: 'month', label: 'This Month' },
          { value: '2months', label: 'Last 2 Months' },
        ].map((btn) => (
          <Button
            key={btn.value}
            variant={activeFilter === btn.value ? 'default' : 'outline'}
            size="sm"
            onClick={() => setQuickFilter(btn.value)}
            className="gap-1.5"
          >
            <Calendar className="h-3.5 w-3.5" />
            {btn.label}
          </Button>
        ))}
      </div>

      {/* Date filters */}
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

      {/* 3 summary cards: Total Sales, Total Returns, Profit */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-emerald-500 mb-1.5">
                <TrendingUp className="h-4 w-4" />
                <span className="text-[10px] uppercase tracking-wider">Total Sales</span>
              </div>
              <div className="text-2xl font-bold text-emerald-500">{formatNGN(metricMap.totalSales || 0)}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">Revenue from sales</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-rose-500 mb-1.5">
                <TrendingDown className="h-4 w-4" />
                <span className="text-[10px] uppercase tracking-wider">Total Returns</span>
              </div>
              <div className="text-2xl font-bold text-rose-500">{formatNGN(metricMap.totalReturns || 0)}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">{((metricMap.totalReturns || 0) / Math.max(1, metricMap.totalSales || 1) * 100).toFixed(1)}% return rate</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-violet-500 mb-1.5">
                <DollarSign className="h-4 w-4" />
                <span className="text-[10px] uppercase tracking-wider">Profit</span>
              </div>
              <div className="text-2xl font-bold text-violet-500">{formatNGN(metricMap.grossProfit || 0)}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">{((metricMap.grossProfit || 0) / Math.max(1, metricMap.netSales || 1) * 100).toFixed(1)}% margin</div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Additional KPIs */}
      {data && (
        <div className="grid sm:grid-cols-3 gap-3">
          <KpiCard icon={<TrendingDown className="h-4 w-4" />} label="Total Cost" value={formatNGN(metricMap.totalCost || 0)} color="text-rose-500" />
          <KpiCard icon={<Wallet className="h-4 w-4" />} label="Net Sales" value={formatNGN(metricMap.netSales || 0)} color="text-violet-500" />
          <KpiCard icon={<Percent className="h-4 w-4" />} label="Profit Margin" value={`${((metricMap.grossProfit || 0) / Math.max(1, metricMap.netSales || 1) * 100).toFixed(1)}%`} color="text-primary" />
        </div>
      )}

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
                <YAxis stroke="oklch(0.65 0.015 250)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => formatNGN(v).replace('₦', '')} />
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

      {/* Daily table with pagination */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Daily Breakdown Table</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-1 p-4">
              {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}
            </div>
          ) : dailyData.length === 0 ? (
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
                {pageData.map((d) => (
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

          {/* Pagination */}
          {dailyData.length > PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
              <div className="text-xs text-muted-foreground">
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, dailyData.length)} of {dailyData.length}
              </div>
              <div className="flex gap-1">
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={currentPage === 1} onClick={() => setPage(p => p - 1)}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <div className="flex items-center px-2 text-xs">{currentPage} / {totalPages}</div>
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={currentPage >= totalPages} onClick={() => setPage(p => p + 1)}>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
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
    categoryName: string | null
    minQty: number
  }>>([])
  const [loading, setLoading] = React.useState(true)
  // Floating drawer: click any category row to slide in a panel listing the
  // products in that category with their cost value, retail value, and profit.
  const [selectedCategoryName, setSelectedCategoryName] = React.useState<string | null>(null)

  React.useEffect(() => {
    Promise.all([
      api.get<InventoryValuation>('/api/reports/inventory'),
      api.get<Array<{ productName: string; sku: string; quantity: number; costPrice: number; sellingPrice: number; categoryId: string | null; categoryName: string | null; minQty: number }>>('/api/stock'),
    ])
      .then(([d, s]) => {
        setData(d)
        // Defensive: the API may return a bare array, OR an envelope like
        // { items: [...] } / { data: [...] }. Always coerce to a real Array.
        const safeStocks = Array.isArray(s) ? s : ((s as any)?.items || (s as any)?.data || [])
        setStocks(safeStocks)
      })
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [])

  const byCategory = React.useMemo(() => {
    // Group by resolved categoryName (NOT categoryId). The API now returns
    // categoryName directly — if a product's categoryId is a stale MongoDB
    // ObjectId, categoryName will be null and the product will fall into the
    // single "Uncategorised" bucket (instead of 10 different broken buckets).
    const stocksList = Array.isArray(stocks) ? stocks : []
    const map = new Map<string, { categoryName: string; totalCost: number; totalRetail: number; quantity: number; skuCount: number }>()
    for (const s of stocksList) {
      const categoryName = (s.categoryName && String(s.categoryName).trim()) || 'Uncategorised'
      const existing = map.get(categoryName) || {
        categoryName,
        totalCost: 0,
        totalRetail: 0,
        quantity: 0,
        skuCount: 0,
      }
      existing.totalCost += s.quantity * s.costPrice
      existing.totalRetail += s.quantity * s.sellingPrice
      existing.quantity += s.quantity
      existing.skuCount += 1
      map.set(categoryName, existing)
    }
    return Array.from(map.values()).sort((a, b) => b.totalCost - a.totalCost)
  }, [stocks])

  // Products in the currently-selected category (matched by name).
  const selectedProducts = React.useMemo(() => {
    if (!selectedCategoryName) return []
    const stocksList = Array.isArray(stocks) ? stocks : []
    return stocksList
      .filter((s) => {
        const name = (s.categoryName && String(s.categoryName).trim()) || 'Uncategorised'
        return name === selectedCategoryName
      })
      .sort((a, b) => (b.quantity * b.costPrice) - (a.quantity * a.costPrice))
  }, [selectedCategoryName, stocks])

  // ... (the rest of InventoryValuationTab — the JSX for KPIs, table, Sheet drawer — stays the same)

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
                  <TableRow
                    key={c.categoryName}
                    className="cursor-pointer hover:bg-accent/40 transition-colors"
                    onClick={() => setSelectedCategoryName(c.categoryName)}
                  >
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-1.5">
                        {c.categoryName}
                        <Eye className="h-3 w-3 text-muted-foreground/60" />
                      </div>
                    </TableCell>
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

      {/* Products drawer — slides in from the right when a category row is clicked.
          Shows each product in that category with cost price, sell price, qty,
          cost value (qty × cost), retail value (qty × sell), and per-product profit. */}
      <Sheet open={!!selectedCategoryName} onOpenChange={(o) => !o && setSelectedCategoryName(null)}>
        <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
          {selectedCategoryName && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <Package className="h-4 w-4" />
                  Products in {selectedCategoryName}
                </SheetTitle>
                <SheetDescription>
                  {selectedProducts.length} product{selectedProducts.length === 1 ? '' : 's'} · Click outside or press ESC to close
                </SheetDescription>
              </SheetHeader>

              {/* Category totals summary */}
              <div className="px-4">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[10px] uppercase text-muted-foreground">Total cost value</div>
                    <div className="font-semibold text-rose-500">
                      {formatNGN(selectedProducts.reduce((s, p) => s + p.quantity * p.costPrice, 0))}
                    </div>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[10px] uppercase text-muted-foreground">Total retail value</div>
                    <div className="font-semibold text-emerald-500">
                      {formatNGN(selectedProducts.reduce((s, p) => s + p.quantity * p.sellingPrice, 0))}
                    </div>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[10px] uppercase text-muted-foreground">Potential profit</div>
                    <div className="font-semibold text-primary">
                      {formatNGN(selectedProducts.reduce((s, p) => s + p.quantity * (p.sellingPrice - p.costPrice), 0))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-4 pb-6">
                {selectedProducts.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">
                    No products in this category.
                  </div>
                ) : (
                  <div className="rounded-md border border-border/40 overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Product</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">Cost Price</TableHead>
                          <TableHead className="text-right">Sell Price</TableHead>
                          <TableHead className="text-right">Cost Value</TableHead>
                          <TableHead className="text-right">Retail Value</TableHead>
                          <TableHead className="text-right">Profit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedProducts.map((s, i) => (
                          <TableRow key={s.sku || `prod-${i}`}>
                            <TableCell>
                              <div className="text-sm font-medium">{s.productName}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">{s.sku || '—'}</div>
                            </TableCell>
                            <TableCell className="text-right text-sm">{formatNumber(s.quantity)}</TableCell>
                            <TableCell className="text-right text-sm">{formatNGN(s.costPrice)}</TableCell>
                            <TableCell className="text-right text-sm">{formatNGN(s.sellingPrice)}</TableCell>
                            <TableCell className="text-right text-sm text-rose-500">{formatNGN(s.quantity * s.costPrice)}</TableCell>
                            <TableCell className="text-right text-sm text-emerald-500">{formatNGN(s.quantity * s.sellingPrice)}</TableCell>
                            <TableCell className="text-right text-sm font-semibold">
                              {formatNGN(s.quantity * (s.sellingPrice - s.costPrice))}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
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