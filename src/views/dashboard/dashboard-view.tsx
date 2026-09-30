// Grox Supermarket — dashboard view (dark theme with filters)
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import {
  TrendingUp, TrendingDown, ShoppingCart, Users, Package, Wallet,
  Receipt, ArrowUpRight, ArrowDownRight, AlertTriangle, RefreshCw,
  type LucideIcon,
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, PieChart, Pie, Cell, BarChart, Bar,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/fetcher'
import { formatNGN, formatNGNCompact, formatNumber, formatDateTime } from '@/lib/constants'
import { useAppStore } from '@/lib/store'

type Range = 'today' | '7d' | '30d' | 'month' | 'custom'

interface DashboardData {
  range: string; paymentMode: string
  todaySales: number; todayTransactions: number; todayAvgOrder: number; todayReturns: number
  prevSales: number; prevTransactions: number; prevAvgOrder: number; prevReturns: number
  salesChange: number; transactionsChange: number; avgOrderChange: number; returnsChange: number
  lowStockCount: number; lowStockItems: any[]; totalStockValue: number
  totalCustomers: number; totalOutstandingCredit: number
  salesTrend: { date: string; total: number; count: number }[]
  paymentModeBreakdown: { mode: string; count: number; total: number }[]
  topProducts: { productId: string; productName: string; totalQuantity: number; totalRevenue: number }[]
  topCategories: { categoryId: string; categoryName: string; totalRevenue: number }[]
  recentSales: any[]
}

const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: 'month', label: 'This Month' },
  { value: 'custom', label: 'Custom' },
]

const PAYMENT_MODES = ['all', 'Cash', 'Bank Transfer', 'POS']

const COLORS = ['oklch(0.52 0.16 152)', 'oklch(0.68 0.19 50)', 'oklch(0.78 0.19 70)', 'oklch(0.68 0.22 16)', 'oklch(0.6 0.18 264)']

export function DashboardView() {
  const [data, setData] = React.useState<DashboardData | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [range, setRange] = React.useState<Range>('today')
  const [paymentMode, setPaymentMode] = React.useState('all')
  const [customStart, setCustomStart] = React.useState('')
  const [customEnd, setCustomEnd] = React.useState('')
  const [autoRefresh, setAutoRefresh] = React.useState(false)
  const { setActiveView } = useAppStore()

  const fetchData = React.useCallback(() => {
    setLoading(true)
    let url = `/api/dashboard?range=${range}&paymentMode=${paymentMode}`
    if (range === 'custom' && customStart && customEnd) {
      url += `&startDate=${customStart}&endDate=${customEnd}`
    }
    api.get<DashboardData>(url).then((d) => {
      setData(d)
      setLoading(false)
    })
  }, [range, paymentMode, customStart, customEnd])

  React.useEffect(() => {
    fetchData()
  }, [fetchData])

  React.useEffect(() => {
    if (!autoRefresh) return
    const interval = setInterval(fetchData, 60000)
    return () => clearInterval(interval)
  }, [autoRefresh, fetchData])

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="lg:col-span-2 h-80 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    )
  }

  const kpis: { label: string; value: string; icon: LucideIcon; change?: number; color: string; onClick?: () => void }[] = [
    { label: 'Total Sales', value: formatNGN(data.todaySales), icon: TrendingUp, change: data.salesChange, color: 'text-emerald-500', onClick: () => setActiveView('reports') },
    { label: 'Transactions', value: formatNumber(data.todayTransactions), icon: ShoppingCart, change: data.transactionsChange, color: 'text-violet-500', onClick: () => setActiveView('sales') },
    { label: 'Avg. Order', value: formatNGN(data.todayAvgOrder), icon: Receipt, change: data.avgOrderChange, color: 'text-blue-500' },
    { label: 'Returns', value: formatNumber(data.todayReturns), icon: TrendingDown, change: data.returnsChange, color: 'text-rose-500', onClick: () => setActiveView('returns') },
  ]

  const trendData = data.salesTrend.map((d) => ({
    date: new Date(d.date).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }),
    sales: d.total, transactions: d.count,
  }))

  const topProductsData = data.topProducts.slice(0, 5).map((p) => ({
    name: (p.productName || '').length > 12 ? p.productName.slice(0, 12) + '…' : p.productName,
    revenue: p.totalRevenue, qty: p.totalQuantity,
  }))

  const tooltipStyle = {
    backgroundColor: 'oklch(0.17 0.018 250)',
    border: '1px solid oklch(0.25 0.018 250)',
    borderRadius: '0.5rem',
    color: 'oklch(0.95 0.005 250)',
  }

  return (
    <div className="space-y-6">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex items-center gap-1.5">
          {RANGE_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              variant={range === opt.value ? 'default' : 'outline'}
              size="sm"
              onClick={() => setRange(opt.value)}
            >
              {opt.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {range === 'custom' && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-background border border-border rounded-md px-2 py-1.5 text-sm text-foreground"
              />
              <span className="text-muted-foreground text-sm">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-background border border-border rounded-md px-2 py-1.5 text-sm text-foreground"
              />
            </>
          )}
          <select
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value)}
            className="bg-background border border-border rounded-md px-3 py-1.5 text-sm text-foreground"
          >
            {PAYMENT_MODES.map(m => <option key={m} value={m}>{m === 'all' ? 'All Payment Modes' : m}</option>)}
          </select>
          <Button
            variant={autoRefresh ? 'default' : 'outline'}
            size="sm"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${autoRefresh ? 'animate-spin' : ''}`} />
            {autoRefresh ? 'Auto' : 'Manual'}
          </Button>
        </div>
      </div>

      {/* KPI cards with % change */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi, i) => (
          <motion.div key={kpi.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Card className={kpi.onClick != null ? 'cursor-pointer hover:border-primary/40 transition-colors' : ''} onClick={kpi.onClick}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between mb-3">
                  <div className={`rounded-lg bg-accent p-2 ${kpi.color}`}>
                    <kpi.icon className="h-4 w-4" />
                  </div>
                  {kpi.change !== undefined && kpi.change !== 0 && (
                    <Badge variant="outline" className={kpi.change > 0 ? 'text-emerald-500 border-emerald-500/30' : 'text-rose-500 border-rose-500/30'}>
                      {kpi.change > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                      {Math.abs(kpi.change)}%
                    </Badge>
                  )}
                </div>
                <div className="text-2xl font-bold tracking-tight">{kpi.value}</div>
                <div className="text-xs text-muted-foreground mt-1">{kpi.label}</div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Secondary KPIs */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Low Stock', value: formatNumber(data.lowStockCount), icon: AlertTriangle, color: data.lowStockCount > 0 ? 'text-amber-500' : 'text-muted-foreground', onClick: () => setActiveView('inventory') },
          { label: 'Stock Value', value: formatNGNCompact(data.totalStockValue), icon: Package, color: 'text-purple-500', onClick: () => setActiveView('inventory') },
          { label: 'Customers', value: formatNumber(data.totalCustomers), icon: Users, color: 'text-pink-500', onClick: () => setActiveView('customers') },
          { label: 'Credit Outstanding', value: formatNGNCompact(data.totalOutstandingCredit), icon: Wallet, color: data.totalOutstandingCredit > 0 ? 'text-orange-500' : 'text-muted-foreground', onClick: () => setActiveView('customers') },
        ].map((kpi, i) => (
          <motion.div key={kpi.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + i * 0.05 }}>
            <Card className={kpi.onClick != null ? 'cursor-pointer hover:border-primary/40 transition-colors' : ''} onClick={kpi.onClick}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className={`rounded-lg bg-accent p-2 ${kpi.color}`}><kpi.icon className="h-4 w-4" /></div>
                <div className="min-w-0">
                  <div className="text-lg font-bold tracking-tight truncate">{kpi.value}</div>
                  <div className="text-xs text-muted-foreground truncate">{kpi.label}</div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Charts row 1: Revenue trend + Payment modes */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Sales Trend</CardTitle>
                <CardDescription className="text-xs">{RANGE_OPTIONS.find(o => o.value === range)?.label || 'Today'}</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setActiveView('reports')}>View reports</Button>
            </div>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="oklch(0.52 0.16 152)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="oklch(0.52 0.16 152)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                <XAxis dataKey="date" stroke="oklch(0.5 0.012 95)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="oklch(0.5 0.012 95)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => formatNGNCompact(v).replace('₦', '')} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [formatNGN(v), 'Sales']} />
                <Area type="monotone" dataKey="sales" stroke="oklch(0.52 0.16 152)" strokeWidth={2.5} fill="url(#salesGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Payment mode breakdown */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Payment Modes</CardTitle>
            <CardDescription className="text-xs">By revenue</CardDescription>
          </CardHeader>
          <CardContent>
            {data.paymentModeBreakdown.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">No sales in this period</div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={data.paymentModeBreakdown} dataKey="total" nameKey="mode" cx="50%" cy="50%" innerRadius={45} outerRadius={80} paddingAngle={2}>
                      {data.paymentModeBreakdown.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatNGN(v)} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-1.5 mt-3">
                  {data.paymentModeBreakdown.map((p, i) => (
                    <div key={p.mode} className="flex items-center gap-2 text-xs">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                      <span className="flex-1 truncate text-muted-foreground">{p.mode}</span>
                      <span className="font-medium">{formatNGNCompact(p.total)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts row 2: Top products + Top categories */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Top Products</CardTitle>
            <CardDescription className="text-xs">By revenue</CardDescription>
          </CardHeader>
          <CardContent>
            {topProductsData.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">No product sales in this period</div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={topProductsData} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" horizontal={false} />
                  <XAxis type="number" stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => formatNGNCompact(v).replace('₦', '')} />
                  <YAxis type="category" dataKey="name" stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} width={80} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatNGN(v)} />
                  <Bar dataKey="revenue" fill="oklch(0.52 0.16 152)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Top Categories</CardTitle>
            <CardDescription className="text-xs">By revenue</CardDescription>
          </CardHeader>
          <CardContent>
            {data.topCategories.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">No category sales in this period</div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={data.topCategories}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                  <XAxis dataKey="categoryName" stroke="oklch(0.5 0.012 95)" fontSize={10} tickLine={false} axisLine={false} width={60} />
                  <YAxis stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => formatNGNCompact(v).replace('₦', '')} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatNGN(v)} />
                  <Bar dataKey="totalRevenue" fill="oklch(0.68 0.19 50)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Tables row: Recent sales + Low stock alerts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Recent Sales</CardTitle>
                <CardDescription className="text-xs">Latest transactions</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setActiveView('sales')}>View all</Button>
            </div>
          </CardHeader>
          <CardContent>
            {data.recentSales.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">No sales yet</div>
            ) : (
              <div className="space-y-2">
                {data.recentSales.map((sale) => (
                  <div key={sale.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-accent/50 transition-colors">
                    <div className="h-9 w-9 rounded-lg bg-brand-gradient text-white flex items-center justify-center shrink-0">
                      <Receipt className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{sale.invoiceNumber}</div>
                      <div className="text-xs text-muted-foreground truncate">{sale.customerName || 'Walk-in'} · {sale.cashierName || 'System'} · {formatDateTime(sale.createdAt)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold">{formatNGN(sale.total)}</div>
                      <div className="text-[10px] text-muted-foreground">{sale.paymentMode}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Low Stock Alerts</CardTitle>
                <CardDescription className="text-xs">{data.lowStockCount} items need restocking</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setActiveView('inventory')}>View all</Button>
            </div>
          </CardHeader>
          <CardContent>
            {data.lowStockItems.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">All items are well stocked</div>
            ) : (
              <div className="space-y-2">
                {data.lowStockItems.map((item) => (
                  <div key={item.productId} className="flex items-center gap-3 p-2 rounded-lg hover:bg-accent/50 transition-colors">
                    <div className="h-9 w-9 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{item.productName}</div>
                      <div className="text-xs text-muted-foreground truncate">SKU: {item.sku || '—'}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold text-amber-500">{item.currentStock}</div>
                      <div className="text-[10px] text-muted-foreground">min: {item.minQty}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}