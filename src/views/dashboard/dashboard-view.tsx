// Grox Supermarket — dashboard view
// Live KPI cards, sales trend chart, top products/categories, recent sales.
//
// Includes a fully-functional filter bar:
//   - Range presets: Today | 7 Days | 30 Days | This Month | Custom | All Time
//   - Custom date pickers (shown only when range === 'custom')
//   - Payment mode dropdown (All | Cash | Bank Transfer | POS | Mobile Money | Credit | Card)
//   - Manual refresh button
//
// Selecting any filter immediately refetches /api/dashboard?range=...&paymentMode=...
// and all KPI cards / charts update to reflect the chosen period.
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import {
  TrendingUp, ShoppingCart, Receipt, ArrowUpRight, ArrowDownRight,
  AlertTriangle, Package, Users, Wallet, RefreshCw, RotateCcw, Calendar,
  type LucideIcon,
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, PieChart, Pie, Cell, BarChart, Bar,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { api } from '@/lib/fetcher'
import { formatNGN, formatNGNCompact, formatNumber, formatDateTime, PERMISSIONS, hasPermission } from '@/lib/constants'
import { useAuth } from '@/components/auth-provider'
import { useAppStore } from '@/lib/store'

type RangeKey = 'today' | '7d' | '30d' | 'month' | 'custom' | 'all'

interface DashboardData {
  range: {
    key: RangeKey
    label: string
    bucket: 'day' | 'week' | 'month'
    start: string
    end: string
    paymentMode: string
  }
  totalSales: number
  transactions: number
  avgOrder: number
  returnsCount: number
  returnsTotal: number
  lowStockCount: number
  totalStockValue: number
  totalRetailValue: number
  totalCustomers: number
  totalOutstandingCredit: number
  salesTrend: { date: string; label: string; total: number; count: number }[]
  paymentBreakdown: { mode: string; total: number }[]
  topProducts: { productId: string; productName: string; totalQuantity: number; totalRevenue: number }[]
  topCategories: { categoryId: string; categoryName: string; totalRevenue: number }[]
  recentSales: Array<{
    id: string
    invoiceNumber: string
    total: number
    paymentMode: string
    customerName: string | null
    cashierName: string | null
    status: string
    createdAt: string
  }>
}

const RANGE_OPTIONS: { value: RangeKey; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: 'month', label: 'This Month' },
  { value: 'custom', label: 'Custom' },
  { value: 'all', label: 'All Time' },
]

const PAYMENT_OPTIONS = [
  { value: 'ALL', label: 'All Payment Modes' },
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'POS', label: 'POS' },
  { value: 'MOBILE_MONEY', label: 'Mobile Money' },
  { value: 'CREDIT', label: 'Credit' },
  { value: 'CARD', label: 'Card' },
  { value: 'STORE_CREDIT', label: 'Store Credit' },
]

const PIE_COLORS = [
  'oklch(0.52 0.16 152)', 'oklch(0.68 0.19 50)', 'oklch(0.78 0.19 70)',
  'oklch(0.68 0.22 16)', 'oklch(0.6 0.18 264)', 'oklch(0.55 0.13 200)',
  'oklch(0.72 0.18 320)',
]

function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function DashboardView() {
  const { setActiveView } = useAppStore()
  const { user, permissions } = useAuth()
  // Dashboard Access is now a grantable permission (Roles & Permissions).
  // It shows stock value, outstanding credit and revenue — figures the owner
  // may want to keep private from managers/cashiers.
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.DASHBOARD_VIEW, permissions)

  // Default to "all" so a freshly-imported database (which may have no sales
  // in the last 30 days) still shows meaningful data on first load.
  const [range, setRange] = React.useState<RangeKey>('all')
  const [paymentMode, setPaymentMode] = React.useState<string>('ALL')
  const thirtyAgo = new Date()
  thirtyAgo.setDate(thirtyAgo.getDate() - 29)
  const [startDate, setStartDate] = React.useState<string>(toISODate(thirtyAgo))
  const [endDate, setEndDate] = React.useState<string>(toISODate(new Date()))

  const [data, setData] = React.useState<DashboardData | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [refreshKey, setRefreshKey] = React.useState(0)

  const buildUrl = React.useCallback(() => {
    const params = new URLSearchParams()
    params.set('range', range)
    params.set('paymentMode', paymentMode)
    if (range === 'custom') {
      params.set('startDate', startDate)
      params.set('endDate', endDate)
    }
    return `/api/dashboard?${params.toString()}`
  }, [range, paymentMode, startDate, endDate])

  React.useEffect(() => {
    if (!canView) return
    setLoading(true)
    api
      .get<DashboardData>(buildUrl())
      .then((d) => {
        setData(d)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [buildUrl, refreshKey, canView])

  const handleRefresh = () => setRefreshKey((k) => k + 1)

  const handleRangeChange = (v: RangeKey) => {
    setRange(v)
    if (v === 'custom') {
      const s = new Date()
      s.setDate(s.getDate() - 29)
      setStartDate(toISODate(s))
      setEndDate(toISODate(new Date()))
    }
  }

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertTriangle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1 max-w-sm">
          You don't have permission to view the Dashboard. It contains sensitive
          business figures — the owner can grant access from Roles &amp; Permissions.
        </p>
      </div>
    )
  }

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-9 w-24 rounded-md" />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="lg:col-span-2 h-80 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    )
  }

  const isToday = range === 'today'
  const periodLabel = isToday ? 'Today' : range === '7d' ? '7 Days' : range === '30d' ? '30 Days' : range === 'month' ? 'This Month' : range === 'all' ? 'All Time' : 'Period'

  const kpis: { label: string; value: string; sub?: string; icon: LucideIcon; trend?: number; trendUp?: boolean; color: string; onClick?: () => void }[] = [
    {
      label: `${periodLabel} Sales`,
      value: formatNGN(data.totalSales),
      sub: data.range.label,
      icon: TrendingUp,
      color: 'text-emerald-500',
      onClick: () => setActiveView('reports'),
    },
    {
      label: 'Transactions',
      value: formatNumber(data.transactions),
      sub: periodLabel,
      icon: ShoppingCart,
      color: 'text-violet-500',
      onClick: () => setActiveView('sales'),
    },
    {
      label: 'Avg. Order Value',
      value: formatNGN(data.avgOrder),
      sub: periodLabel,
      icon: Receipt,
      color: 'text-blue-500',
    },
    {
      label: 'Returns',
      value: formatNumber(data.returnsCount),
      sub: data.returnsCount > 0 ? `${formatNGNCompact(data.returnsTotal)} refunded` : periodLabel,
      icon: RotateCcw,
      color: data.returnsCount > 0 ? 'text-rose-500' : 'text-muted-foreground',
      onClick: () => setActiveView('returns'),
    },
    {
      label: 'Low Stock Items',
      value: formatNumber(data.lowStockCount),
      sub: 'live',
      icon: AlertTriangle,
      color: data.lowStockCount > 0 ? 'text-amber-500' : 'text-muted-foreground',
      onClick: () => setActiveView('inventory'),
    },
    {
      label: 'Stock Value',
      value: formatNGNCompact(data.totalStockValue),
      sub: 'live (cost)',
      icon: Package,
      color: 'text-purple-500',
      onClick: () => setActiveView('inventory'),
    },
    {
      label: 'Total Customers',
      value: formatNumber(data.totalCustomers),
      sub: 'live',
      icon: Users,
      color: 'text-pink-500',
      onClick: () => setActiveView('customers'),
    },
    {
      label: 'Outstanding Credit',
      value: formatNGNCompact(data.totalOutstandingCredit),
      sub: 'live',
      icon: Wallet,
      color: data.totalOutstandingCredit > 0 ? 'text-orange-500' : 'text-muted-foreground',
      onClick: () => setActiveView('customers'),
    },
  ]

  const trendData = data.salesTrend.map((d) => ({
    label: d.label,
    sales: d.total,
    transactions: d.count,
  }))

  const topProductsData = data.topProducts.slice(0, 5).map((p) => {
    const rawName = p.productName || 'Unknown Product'
    const name = rawName.length > 14 ? rawName.slice(0, 14) + '…' : rawName
    return { name, revenue: p.totalRevenue, qty: p.totalQuantity }
  })

  return (
    <div className="space-y-6">
      {/* ---- Filter bar ---- */}
      <Card className="overflow-hidden">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {RANGE_OPTIONS.map((opt) => (
                <Button
                  key={opt.value}
                  size="sm"
                  variant={range === opt.value ? 'default' : 'outline'}
                  onClick={() => handleRangeChange(opt.value)}
                  className="h-8"
                >
                  {opt.label}
                </Button>
              ))}
            </div>

            {range === 'custom' && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-border bg-background">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-7 w-[150px] text-xs px-2"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-7 w-[150px] text-xs px-2"
                />
              </div>
            )}

            <Select value={paymentMode} onValueChange={setPaymentMode}>
              <SelectTrigger className="h-8 w-[180px] text-xs">
                <SelectValue placeholder="All Payment Modes" />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button size="sm" variant="outline" onClick={handleRefresh} className="h-8 ml-auto">
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Refresh
            </Button>
          </div>

          <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{data.range.label}</span>
            <span>•</span>
            <span>
              {data.range.bucket === 'day' ? 'Daily' : data.range.bucket === 'week' ? 'Weekly' : 'Monthly'} buckets
            </span>
            {data.range.paymentMode !== 'ALL' && (
              <>
                <span>•</span>
                <Badge variant="secondary" className="text-[10px]">{data.range.paymentMode.replace(/_/g, ' ')}</Badge>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* KPI grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.slice(0, 4).map((kpi, i) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <Card
              className={kpi.onClick ? 'cursor-pointer hover:border-primary/40 transition-colors' : ''}
              onClick={kpi.onClick}
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between mb-3">
                  <div className={kpi.color}>
                    <kpi.icon className="h-5 w-5" />
                  </div>
                  {kpi.trend !== undefined && (
                    <Badge variant="outline" className={kpi.trendUp ? 'text-emerald-500 border-emerald-500/30' : 'text-rose-500 border-rose-500/30'}>
                      {kpi.trendUp ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                      {Math.abs(kpi.trend)}%
                    </Badge>
                  )}
                </div>
                <div className="text-2xl font-bold tracking-tight">{kpi.value}</div>
                <div className="text-xs text-muted-foreground mt-1">{kpi.label}</div>
                {kpi.sub && <div className="text-[10px] text-muted-foreground/70 mt-0.5">{kpi.sub}</div>}
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Secondary KPIs */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {kpis.slice(4).map((kpi, i) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 + i * 0.05 }}
          >
            <Card
              className={kpi.onClick ? 'cursor-pointer hover:border-primary/40 transition-colors' : ''}
              onClick={kpi.onClick}
            >
              <CardContent className="p-4 flex items-center gap-4">
                <div className={`rounded-lg bg-accent p-2.5 ${kpi.color}`}>
                  <kpi.icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-lg font-bold tracking-tight truncate">{kpi.value}</div>
                  <div className="text-xs text-muted-foreground truncate">{kpi.label}</div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Sales trend */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Sales Trend</CardTitle>
                <CardDescription className="text-xs">{data.range.label}</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setActiveView('reports')}>
                View reports
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {trendData.every((d) => d.sales === 0) ? (
              <div className="h-[280px] flex flex-col items-center justify-center text-sm text-muted-foreground">
                <TrendingUp className="h-10 w-10 mb-3 opacity-30" />
                No sales in this period.
                <div className="text-xs mt-1">Try a different date range or payment mode.</div>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={trendData}>
                  <defs>
                    <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="oklch(0.52 0.16 152)" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="oklch(0.52 0.16 152)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="oklch(0.5 0.012 95)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    interval={trendData.length > 14 ? Math.floor(trendData.length / 8) : 0}
                  />
                  <YAxis
                    stroke="oklch(0.5 0.012 95)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatNGNCompact(v).replace('₦', '').replace('NGN', '')}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'oklch(0.17 0.018 250)',
                      border: '1px solid oklch(0.25 0.018 250)',
                      borderRadius: '0.5rem',
                      color: 'oklch(0.95 0.005 250)',
                    }}
                    formatter={(v: number) => [formatNGN(v), 'Sales']}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    stroke="oklch(0.52 0.16 152)"
                    strokeWidth={2.5}
                    fill="url(#salesGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Payment mode breakdown */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Payment Modes</CardTitle>
            <CardDescription className="text-xs">Revenue split for {data.range.label.split(' – ')[0]}</CardDescription>
          </CardHeader>
          <CardContent>
            {data.paymentBreakdown.length === 0 ? (
              <div className="h-[220px] flex flex-col items-center justify-center text-sm text-muted-foreground">
                <Wallet className="h-8 w-8 mb-2 opacity-30" />
                No sales in this period.
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie
                      data={data.paymentBreakdown}
                      dataKey="total"
                      nameKey="mode"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={2}
                    >
                      {data.paymentBreakdown.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'oklch(0.17 0.018 250)',
                        border: '1px solid oklch(0.25 0.018 250)',
                        borderRadius: '0.5rem',
                        color: 'oklch(0.95 0.005 250)',
                      }}
                      formatter={(v: number, _n: string, p: { payload?: { mode?: string } }) => [
                        formatNGN(v),
                        p?.payload?.mode?.replace(/_/g, ' ') || '',
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-1.5 mt-3">
                  {data.paymentBreakdown.slice(0, 5).map((p, i) => (
                    <div key={p.mode} className="flex items-center gap-2 text-xs">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                      <span className="flex-1 truncate text-muted-foreground">{p.mode.replace(/_/g, ' ')}</span>
                      <span className="font-medium">{formatNGNCompact(p.total)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top categories + Top products + Recent sales */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Top categories */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Top Categories</CardTitle>
            <CardDescription className="text-xs">By revenue • {data.range.label.split(' – ')[0]}</CardDescription>
          </CardHeader>
          <CardContent>
            {data.topCategories.length === 0 ? (
              <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">
                No category sales in this period.
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie
                      data={data.topCategories.slice(0, 5)}
                      dataKey="totalRevenue"
                      nameKey="categoryName"
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={70}
                      paddingAngle={2}
                    >
                      {data.topCategories.slice(0, 5).map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'oklch(0.17 0.018 250)',
                        border: '1px solid oklch(0.25 0.018 250)',
                        borderRadius: '0.5rem',
                        color: 'oklch(0.95 0.005 250)',
                      }}
                      formatter={(v: number) => formatNGN(v)}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-1.5 mt-3">
                  {data.topCategories.slice(0, 4).map((c, i) => (
                    <div key={c.categoryId} className="flex items-center gap-2 text-xs">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                      <span className="flex-1 truncate text-muted-foreground">{c.categoryName || 'Uncategorized'}</span>
                      <span className="font-medium">{formatNGNCompact(c.totalRevenue)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Top products */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Top Products</CardTitle>
                <CardDescription className="text-xs">By revenue • {data.range.label.split(' – ')[0]}</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setActiveView('reports')}>
                View all
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {topProductsData.length === 0 ? (
              <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">
                No product sales in this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={topProductsData} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" horizontal={false} />
                  <XAxis
                    type="number"
                    stroke="oklch(0.5 0.012 95)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatNGNCompact(v).replace('₦', '').replace('NGN', '')}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    stroke="oklch(0.5 0.012 95)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    width={90}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'oklch(0.17 0.018 250)',
                      border: '1px solid oklch(0.25 0.018 250)',
                      borderRadius: '0.5rem',
                      color: 'oklch(0.95 0.005 250)',
                    }}
                    formatter={(v: number) => formatNGN(v)}
                  />
                  <Bar dataKey="revenue" fill="oklch(0.52 0.16 152)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Recent sales */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Recent Sales</CardTitle>
                <CardDescription className="text-xs">Latest transactions in period</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => setActiveView('sales')}>
                View all
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {data.recentSales.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground">
                No sales in this period.
                <div className="text-xs mt-1">Try a wider date range.</div>
              </div>
            ) : (
              <div className="space-y-2">
                {data.recentSales.map((sale) => (
                  <div
                    key={sale.id}
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-accent/50 transition-colors"
                  >
                    <div className="h-9 w-9 rounded-lg bg-brand-gradient text-white flex items-center justify-center shrink-0">
                      <Receipt className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{sale.invoiceNumber}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {sale.customerName || 'Walk-in'} • {formatDateTime(sale.createdAt)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold">{formatNGN(sale.total)}</div>
                      <div className="text-[10px] text-muted-foreground">{sale.paymentMode.replace(/_/g, ' ')}</div>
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