// Grox Supermarket — Returns view (4-step process + full history with filters)
'use client'

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  Undo2, Search, Loader2, ArrowRight, ArrowLeft, AlertCircle,
  Receipt as ReceiptIcon, CheckCircle2, History, Plus, Minus, X,
  ChevronLeft, ChevronRight, Download, RefreshCw, Calendar,
  TrendingDown, Wallet, Package2, Eye,
  Banknote, Smartphone, Landmark, CreditCard, ArrowLeftRight,
  Wine, Coffee, Cookie, Milk, Tag,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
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
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts'
import { api } from '@/lib/fetcher'
import { useAppStore } from '@/lib/store'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatNGNCompact, formatNumber, formatDateTime,
  PERMISSIONS, hasPermission,
} from '@/lib/constants'
import type { PaymentMode } from '@/lib/types'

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

interface SaleDetail {
  id: string
  invoiceNumber: string
  items: SaleItem[]
  subtotal: number
  discount: number
  total: number
  paymentMode: PaymentMode
  customerName: string | null
  cashierName: string | null
  status: string
  createdAt: string
}

interface ReturnRecord {
  id: string
  saleId: string
  invoiceNumber: string
  items: Array<{ productId: string; productName: string; quantity: number; price: number; subtotal: number }>
  totalRefund: number
  refundMethod: string
  processedByName: string | null
  reason: string | null
  createdAt: string
}

interface ReturnsResponse {
  items: ReturnRecord[]
  total: number
  page: number
  limit: number
  stats: { totalRefunds: number; returnsCount: number; avgRefund: number; itemsReturned: number }
  trend: { date: string; total: number }[]
}

const REFUND_METHODS: { value: PaymentMode | 'STORE_CREDIT'; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'MOBILE_MONEY', label: 'Mobile Money' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'POS', label: 'POS' },
  { value: 'STORE_CREDIT', label: 'Store Credit' },
]

const PAYMENT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  CASH: Banknote, MOBILE_MONEY: Smartphone, BANK_TRANSFER: Landmark, POS: CreditCard, CREDIT: ArrowLeftRight,
}

function getProductIcon(name: string) {
  const n = (name || '').toLowerCase()
  if (n.includes('malt') || n.includes('beer') || n.includes('wine') || n.includes('bitter') || n.includes('drink')) return Wine
  if (n.includes('milo') || n.includes('coffee') || n.includes('tea')) return Coffee
  if (n.includes('milk') || n.includes('cream')) return Milk
  if (n.includes('biscuit') || n.includes('cookie') || n.includes('snack')) return Cookie
  return Tag
}

const PAGE_SIZE = 20

const tooltipStyle = {
  backgroundColor: 'oklch(0.17 0.018 250)',
  border: '1px solid oklch(0.25 0.018 250)',
  borderRadius: '0.5rem',
  color: 'oklch(0.95 0.005 250)',
}

export function ReturnsView() {
  const {user, permissions } = useAuth()
  const { setActiveView } = useAppStore()
  const canReturn = hasPermission(user?.role || 'CASHIER', PERMISSIONS.POS_RETURNS, permissions)

  // 4-step process state
  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(1)
  const [invoiceQuery, setInvoiceQuery] = React.useState('')
  const [loadingSale, setLoadingSale] = React.useState(false)
  const [sale, setSale] = React.useState<SaleDetail | null>(null)
  const [returnQtys, setReturnQtys] = React.useState<Record<string, number>>({})
  const [refundMethod, setRefundMethod] = React.useState<PaymentMode>('CASH')
  const [reason, setReason] = React.useState('')
  const [processing, setProcessing] = React.useState(false)

  // History state
  const [returns, setReturns] = React.useState<ReturnRecord[]>([])
  const [total, setTotal] = React.useState(0)
  const [page, setPage] = React.useState(1)
  const [loadingReturns, setLoadingReturns] = React.useState(true)
  const [selectedReturn, setSelectedReturn] = React.useState<ReturnRecord | null>(null)
  const [stats, setStats] = React.useState({ totalRefunds: 0, returnsCount: 0, avgRefund: 0, itemsReturned: 0 })
  const [trend, setTrend] = React.useState<{ date: string; total: number }[]>([])

  // Filters
  const [startDate, setStartDate] = React.useState('2025-11-01')
  const [endDate, setEndDate] = React.useState('')
  const [refundMethodFilter, setRefundMethodFilter] = React.useState('ALL')
  const [searchInput, setSearchInput] = React.useState('')
  const [search, setSearch] = React.useState('')

  React.useEffect(() => {
    const handle = setTimeout(() => { setSearch(searchInput); setPage(1) }, 500)
    return () => clearTimeout(handle)
  }, [searchInput])

  const fetchReturns = React.useCallback(async () => {
    setLoadingReturns(true)
    try {
      const query: Record<string, string | number | undefined> = { page, limit: PAGE_SIZE }
      if (startDate) query.startDate = startDate
      if (endDate) query.endDate = endDate + 'T23:59:59.999Z'
      if (refundMethodFilter !== 'ALL') query.refundMethod = refundMethodFilter
      if (search.trim()) query.search = search.trim()
      const res = await api.get<ReturnsResponse>('/api/returns', { query })
      setReturns(res.items || [])
      setTotal(res.total)
      setStats(res.stats || { totalRefunds: 0, returnsCount: 0, avgRefund: 0, itemsReturned: 0 })
      setTrend(res.trend || [])
    } catch {} finally { setLoadingReturns(false) }
  }, [page, startDate, endDate, refundMethodFilter, search])

  React.useEffect(() => { if (canReturn) fetchReturns() }, [fetchReturns, canReturn])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const trendData = trend.map(d => ({ date: new Date(d.date).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }), refunds: d.total }))

  async function lookupInvoice() {
    const q = invoiceQuery.trim().toUpperCase()
    if (!q) { toast.error('Enter an invoice number'); return }
    setLoadingSale(true); setSale(null)
    try {
      const data = await api.get<SaleDetail>(`/api/sales/${encodeURIComponent(q)}`)
      setSale(data); setReturnQtys({}); setStep(2)
    } catch {} finally { setLoadingSale(false) }
  }

  function getRefundTotal() {
    if (!sale) return 0
    return sale.items.reduce((acc, it) => {
      const qty = returnQtys[it.productId] || 0
      if (qty <= 0) return acc
      const perUnit = it.quantity > 0 ? it.subtotal / it.quantity : 0
      return acc + qty * perUnit
    }, 0)
  }

  function resetForm() {
    setStep(1); setInvoiceQuery(''); setSale(null); setReturnQtys({}); setReason(''); setRefundMethod('CASH')
  }

  async function processReturn() {
    if (!sale || !user) return
    const items = sale.items.map(it => {
      const qty = Math.max(0, Math.floor(returnQtys[it.productId] || 0))
      if (qty <= 0) return null
      const perUnit = it.quantity > 0 ? it.subtotal / it.quantity : 0
      return { productId: it.productId, productName: it.productName, quantity: qty, price: perUnit, subtotal: qty * perUnit, type: it.type, packCount: it.packCount }
    }).filter(Boolean) as any[]
    if (items.length === 0) { toast.error('Enter at least one return quantity'); return }
    setProcessing(true)
    try {
      const result = await api.post<ReturnRecord>('/api/returns', {
        saleId: sale.id, invoiceNumber: sale.invoiceNumber, items, refundMethod,
        reason: reason.trim() || undefined, processedById: user.id, processedByName: user.username,
      })
      toast.success(`Return processed: ${formatNGN(result.totalRefund)} refunded`)
      fetchReturns()
      resetForm()
      setActiveView('receipt')
    } catch {} finally { setProcessing(false) }
  }

  function exportCSV() {
    const headers = ['Invoice', 'Date', 'Items', 'Refund', 'Method', 'Reason', 'Processed By']
    const rows = returns.map(r => [
      r.invoiceNumber, new Date(r.createdAt).toISOString(), r.items?.length || 0,
      r.totalRefund?.toFixed(2), r.refundMethod, r.reason || '', r.processedByName || '',
    ])
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `grox-returns-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
    URL.revokeObjectURL(url); toast.success(`Exported ${rows.length} return(s)`)
  }

  if (!canReturn) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">You don't have permission to process returns.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Undo2 className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Process Return</h2>
        <Badge variant="outline" className="text-[10px] ml-2">Step {step} of 4</Badge>
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-1 text-[11px]">
        {['Lookup', 'Items', 'Refund', 'Confirm'].map((label, i) => {
          const n = (i + 1) as 1 | 2 | 3 | 4
          const active = step >= n
          return (
            <div key={label} className="flex items-center gap-1 flex-1">
              <div className={`h-1.5 rounded-full transition-all flex-1 ${active ? 'bg-primary' : 'bg-muted'}`} />
              <span className={active ? 'text-primary font-medium' : 'text-muted-foreground'}>{label}</span>
            </div>
          )
        })}
      </div>

      <AnimatePresence mode="wait">
        {/* Step 1: Lookup */}
        {step === 1 && (
          <motion.div key="s1" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Card><CardContent className="p-6">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">Invoice number</Label>
              <div className="flex gap-2 max-w-md">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input value={invoiceQuery} onChange={e => setInvoiceQuery(e.target.value)} placeholder="INV-00001" className="pl-9 font-mono uppercase" onKeyDown={e => { if (e.key === 'Enter') lookupInvoice() }} />
                </div>
                <Button onClick={lookupInvoice} disabled={loadingSale}>{loadingSale ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Lookup</Button>
              </div>
            </CardContent></Card>
          </motion.div>
        )}

        {/* Step 2: Items */}
        {step === 2 && sale && (
          <motion.div key="s2" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <CardTitle className="text-base flex items-center gap-2"><ReceiptIcon className="h-4 w-4" /> {sale.invoiceNumber}</CardTitle>
                  <div className="text-xs text-muted-foreground">{formatDateTime(sale.createdAt)} · {sale.customerName || 'Walk-in'} · {sale.cashierName}</div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader><TableRow>
                    <TableHead>Product</TableHead><TableHead className="text-right">Purchased</TableHead>
                    <TableHead className="text-right">Unit price</TableHead><TableHead className="text-right">Return qty</TableHead>
                    <TableHead className="text-right">Refund</TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {sale.items.map(it => {
                      const qty = returnQtys[it.productId] || 0
                      const perUnit = it.quantity > 0 ? it.subtotal / it.quantity : 0
                      const Icon = getProductIcon(it.productName || '')
                      return (
                        <TableRow key={it.productId}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div className="h-8 w-8 rounded-lg bg-accent flex items-center justify-center shrink-0"><Icon className="h-4 w-4 text-primary" /></div>
                              <div><div className="text-sm font-medium">{it.productName}</div><div className="text-[10px] text-muted-foreground font-mono">{it.sku}</div></div>
                            </div>
                          </TableCell>
                          <TableCell className="text-right">{it.quantity}</TableCell>
                          <TableCell className="text-right">{formatNGN(perUnit)}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setReturnQtys(q => ({ ...q, [it.productId]: Math.max(0, (q[it.productId] || 0) - 1) }))}><Minus className="h-3 w-3" /></Button>
                              <Input type="number" min={0} max={it.quantity} value={qty} onChange={e => { const n = parseInt(e.target.value, 10); if (!isNaN(n) && n >= 0 && n <= it.quantity) setReturnQtys(q => ({ ...q, [it.productId]: n })) }} className="w-16 h-7 text-center text-xs px-1" />
                              <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setReturnQtys(q => ({ ...q, [it.productId]: Math.min(it.quantity, (q[it.productId] || 0) + 1) }))}><Plus className="h-3 w-3" /></Button>
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-semibold">{qty > 0 ? formatNGN(qty * perUnit) : '—'}</TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
                <div className="px-4 py-3 border-t border-border/40 flex items-center justify-between">
                  <div className="text-sm"><span className="text-muted-foreground">Total refund: </span><span className="font-bold text-primary text-base">{formatNGN(getRefundTotal())}</span></div>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={resetForm}><ArrowLeft className="h-3.5 w-3.5" /> Start over</Button>
                    <Button disabled={getRefundTotal() <= 0} onClick={() => setStep(3)}>Continue <ArrowRight className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Step 3: Refund method + reason */}
        {step === 3 && sale && (
          <motion.div key="s3" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Card><CardContent className="p-6 space-y-4">
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">Refund method</Label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {REFUND_METHODS.map(m => (
                    <button key={m.value} type="button" onClick={() => setRefundMethod(m.value)}
                      className={`rounded-md border px-3 py-2 text-xs font-medium transition-all ${refundMethod === m.value ? 'border-primary bg-primary/15 text-primary' : 'border-border/40 bg-background/30 hover:bg-accent/40'}`}>
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block">Reason <span className="text-muted-foreground/70">(optional)</span></Label>
                <Textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Why is this return being processed?" rows={3} />
              </div>
              <div className="rounded-md bg-muted/40 p-3 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Refund total</span><span className="font-bold text-primary text-base">{formatNGN(getRefundTotal())}</span></div>
                <div className="text-[10px] text-muted-foreground mt-1">Refund via {refundMethod.replace(/_/g, ' ')} · stock will be returned to inventory</div>
              </div>
              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep(2)}><ArrowLeft className="h-3.5 w-3.5" /> Back</Button>
                <Button onClick={() => setStep(4)}>Review <ArrowRight className="h-3.5 w-3.5" /></Button>
              </div>
            </CardContent></Card>
          </motion.div>
        )}

        {/* Step 4: Confirm */}
        {step === 4 && sale && (
          <motion.div key="s4" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Card><CardContent className="p-6 space-y-3">
              <div className="flex items-center gap-2 text-emerald-500"><CheckCircle2 className="h-5 w-5" /><span className="font-semibold">Ready to process</span></div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><div className="text-[10px] uppercase text-muted-foreground">Invoice</div><div className="font-mono font-medium">{sale.invoiceNumber}</div></div>
                <div><div className="text-[10px] uppercase text-muted-foreground">Refund method</div><div className="font-medium">{refundMethod.replace(/_/g, ' ')}</div></div>
                <div><div className="text-[10px] uppercase text-muted-foreground">Items being returned</div><div className="font-medium">{sale.items.filter(it => (returnQtys[it.productId] || 0) > 0).length}</div></div>
                <div><div className="text-[10px] uppercase text-muted-foreground">Refund amount</div><div className="font-bold text-primary">{formatNGN(getRefundTotal())}</div></div>
              </div>
              {reason && <div className="rounded-md bg-muted/40 p-3 text-xs"><div className="text-[10px] uppercase text-muted-foreground mb-1">Reason</div>{reason}</div>}
              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(3)}><ArrowLeft className="h-3.5 w-3.5" /> Back</Button>
                <Button onClick={processReturn} disabled={processing} className="glow-primary">{processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <><CheckCircle2 className="h-4 w-4" /> Process return</>}</Button>
              </div>
            </CardContent></Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===== Returns History ===== */}
      <div className="space-y-4 pt-4">
        {/* Summary cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total Refunds', value: formatNGN(stats.totalRefunds), icon: TrendingDown, color: 'text-rose-500' },
            { label: 'Returns Count', value: formatNumber(stats.returnsCount), icon: Undo2, color: 'text-amber-500' },
            { label: 'Avg. Refund', value: formatNGN(stats.avgRefund), icon: Wallet, color: 'text-blue-500' },
            { label: 'Items Returned', value: formatNumber(stats.itemsReturned), icon: Package2, color: 'text-violet-500' },
          ].map((kpi, i) => (
            <motion.div key={kpi.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <Card><CardContent className="p-5">
                <div className="flex items-start justify-between mb-3">
                  <div className={`rounded-lg bg-accent p-2 ${kpi.color}`}><kpi.icon className="h-4 w-4" /></div>
                </div>
                <div className="text-2xl font-bold tracking-tight">{kpi.value}</div>
                <div className="text-xs text-muted-foreground mt-1">{kpi.label}</div>
              </CardContent></Card>
            </motion.div>
          ))}
        </div>

        {/* Trend chart */}
        {trendData.length > 0 && (
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><TrendingDown className="h-4 w-4" /> Returns Trend</CardTitle></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.5 0 0 / 0.1)" vertical={false} />
                  <XAxis dataKey="date" stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="oklch(0.5 0.012 95)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={v => formatNGNCompact(v).replace('₦', '')} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatNGN(v)} />
                  <Bar dataKey="refunds" fill="oklch(0.68 0.22 16)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}

        {/* Filters */}
        <Card><CardContent className="p-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
            <div className="flex-1 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">Start date</label>
                <div className="relative"><Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" /><Input type="date" value={startDate} onChange={e => { setStartDate(e.target.value); setPage(1) }} className="pl-8 h-9 text-sm" /></div>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">End date</label>
                <div className="relative"><Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" /><Input type="date" value={endDate} onChange={e => { setEndDate(e.target.value); setPage(1) }} className="pl-8 h-9 text-sm" /></div>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">Method</label>
                <Select value={refundMethodFilter} onValueChange={v => { setRefundMethodFilter(v); setPage(1) }}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All methods</SelectItem>
                    <SelectItem value="CASH">Cash</SelectItem>
                    <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
                    <SelectItem value="POS">POS</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1">Search</label>
                <div className="relative"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" /><Input value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="Invoice number" className="pl-8 h-9 text-sm" /></div>
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button variant="outline" size="sm" onClick={fetchReturns}><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
              <Button variant="outline" size="sm" onClick={exportCSV} disabled={returns.length === 0}><Download className="h-3.5 w-3.5" /> CSV</Button>
            </div>
          </div>
        </CardContent></Card>

        {/* Returns table */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2"><History className="h-4 w-4" /> Returns History <Badge variant="secondary" className="text-[10px] font-mono">{total} total</Badge></CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loadingReturns ? (
              <div className="space-y-2 p-4">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}</div>
            ) : returns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground"><Undo2 className="h-10 w-10 mb-2 opacity-40" /> No returns match your filters.</div>
            ) : (
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Invoice</TableHead><TableHead>Date</TableHead>
                  <TableHead className="text-center hidden sm:table-cell">Items</TableHead>
                  <TableHead className="text-right">Refund</TableHead><TableHead>Method</TableHead>
                  <TableHead className="hidden md:table-cell">Reason</TableHead>
                  <TableHead className="hidden lg:table-cell">By</TableHead><TableHead className="text-right">View</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {returns.map((r, i) => {
                    const PayIcon = PAYMENT_ICONS[r.refundMethod] || Banknote
                    return (
                      <motion.tr key={r.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.2) }}
                        className="cursor-pointer hover:bg-accent/40" onClick={() => setSelectedReturn(r)}>
                        <TableCell className="font-mono text-xs text-primary">{r.invoiceNumber}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</TableCell>
                        <TableCell className="text-center hidden sm:table-cell"><Badge variant="outline" className="text-[10px]">{r.items?.length || 0}</Badge></TableCell>
                        <TableCell className="text-right font-semibold text-rose-500">-{formatNGN(r.totalRefund)}</TableCell>
                        <TableCell><div className="flex items-center gap-1"><PayIcon className="h-3 w-3 text-muted-foreground" /><span className="text-xs">{r.refundMethod}</span></div></TableCell>
                        <TableCell className="hidden md:table-cell text-xs text-muted-foreground truncate max-w-[150px]">{r.reason || '—'}</TableCell>
                        <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">{r.processedByName || '—'}</TableCell>
                        <TableCell className="text-right"><Button variant="ghost" size="icon" className="h-7 w-7" onClick={e => { e.stopPropagation(); setSelectedReturn(r) }}><Eye className="h-3.5 w-3.5" /></Button></TableCell>
                      </motion.tr>
                    )
                  })}
                </TableBody>
              </Table>
            )}
            {total > PAGE_SIZE && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
                <div className="text-xs text-muted-foreground">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}</div>
                <div className="flex gap-1">
                  <Button variant="outline" size="icon" className="h-7 w-7" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-3.5 w-3.5" /></Button>
                  <div className="flex items-center px-2 text-xs">{page} / {totalPages}</div>
                  <Button variant="outline" size="icon" className="h-7 w-7" disabled={page >= totalPages} onClick={() => setPage(page + 1)}><ChevronRight className="h-3.5 w-3.5" /></Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detail drawer */}
      <Sheet open={!!selectedReturn} onOpenChange={o => !o && setSelectedReturn(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {selectedReturn && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2"><Undo2 className="h-4 w-4" /> {selectedReturn.invoiceNumber}</SheetTitle>
                <SheetDescription>{formatDateTime(selectedReturn.createdAt)}</SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-6 space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg border border-border/40 p-2.5"><div className="text-[10px] uppercase text-muted-foreground">Refund Method</div><div className="font-medium">{selectedReturn.refundMethod}</div></div>
                  <div className="rounded-lg border border-border/40 p-2.5"><div className="text-[10px] uppercase text-muted-foreground">Processed By</div><div className="font-medium">{selectedReturn.processedByName || '—'}</div></div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Returned Items ({selectedReturn.items?.length || 0})</div>
                  <div className="space-y-2">
                    {selectedReturn.items && selectedReturn.items.length > 0 ? (
                      selectedReturn.items.map((it, idx) => {
                        const Icon = getProductIcon(it.productName || '')
                        return (
                          <div key={idx} className="flex items-center gap-3 rounded-lg border border-border/40 p-2.5 hover:bg-accent/30 transition-colors">
                            <div className="h-9 w-9 rounded-lg bg-accent flex items-center justify-center shrink-0"><Icon className="h-4 w-4 text-primary" /></div>
                            <div className="flex-1 min-w-0"><div className="text-sm font-medium truncate">{it.productName || 'Unknown'}</div><div className="text-[10px] text-muted-foreground">{it.quantity} × {formatNGN(it.price)}</div></div>
                            <div className="text-right shrink-0"><div className="text-sm font-semibold text-rose-500">-{formatNGN(it.subtotal)}</div></div>
                          </div>
                        )
                      })
                    ) : <div className="text-center py-4 text-sm text-muted-foreground">No items found</div>}
                  </div>
                </div>
                <Separator />
                <div className="flex justify-between text-base font-bold"><span>Total Refund</span><span className="text-rose-500">{formatNGN(selectedReturn.totalRefund)}</span></div>
                {selectedReturn.reason && <div className="rounded-md bg-muted/40 p-3 text-xs"><div className="text-[10px] uppercase text-muted-foreground mb-1">Reason</div>{selectedReturn.reason}</div>}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}