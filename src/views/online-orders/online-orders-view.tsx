'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  ShoppingBag, Search, Loader2, AlertCircle, CheckCircle2,
  Package, Truck, Home, XCircle, Clock, Phone, MapPin, ChevronRight,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import { formatNGN, formatDateTime } from '@/lib/constants'
import { api } from '@/lib/fetcher'

interface OnlineOrder {
  id: string
  orderNumber: string
  customerName: string
  customerPhone: string
  deliveryAddress: string
  items: Array<{ productName: string; quantity: number; price: number; subtotal: number }>
  subtotal: number
  deliveryFee: number
  total: number
  status: string
  paymentMethod: string
  paymentConfirmedAt: string | null
  createdAt: string
  note: string | null
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: any }> = {
  PENDING: { label: 'Pending Payment', color: 'bg-amber-500/15 text-amber-500 border-amber-500/30', icon: Clock },
  PAID: { label: 'Paid', color: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30', icon: CheckCircle2 },
  PROCESSING: { label: 'Processing', color: 'bg-blue-500/15 text-blue-500 border-blue-500/30', icon: Package },
  SHIPPED: { label: 'Shipped', color: 'bg-violet-500/15 text-violet-500 border-violet-500/30', icon: Truck },
  DELIVERED: { label: 'Delivered', color: 'bg-muted text-muted-foreground', icon: Home },
  CANCELLED: { label: 'Cancelled', color: 'bg-rose-500/15 text-rose-500 border-rose-500/30', icon: XCircle },
}

export function OnlineOrdersView() {
  const [orders, setOrders] = React.useState<OnlineOrder[]>([])
  const [loading, setLoading] = React.useState(true)
  const [filter, setFilter] = React.useState('ALL')
  const [search, setSearch] = React.useState('')
  const [selected, setSelected] = React.useState<OnlineOrder | null>(null)
  const [actionLoading, setActionLoading] = React.useState(false)

  const fetchOrders = React.useCallback(() => {
    setLoading(true)
    const params = new URLSearchParams()
    if (filter !== 'ALL') params.set('status', filter)
    api.get<{ data: OnlineOrder[] }>(`/api/online-orders?${params}`)
      .then((res: any) => {
        const data = Array.isArray(res) ? res : (res?.data || [])
        setOrders(data)
      })
      .catch(() => toast.error('Failed to load orders'))
      .finally(() => setLoading(false))
  }, [filter])

  React.useEffect(() => {
    fetchOrders()
    // Poll every 30 seconds for new orders
    const interval = setInterval(fetchOrders, 30000)
    return () => clearInterval(interval)
  }, [fetchOrders])

  const filtered = React.useMemo(() => {
    if (!search.trim()) return orders
    const q = search.toLowerCase()
    return orders.filter(o =>
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerPhone.includes(q)
    )
  }, [orders, search])

  const pendingCount = orders.filter(o => o.status === 'PENDING').length

  async function handleAction(orderId: string, action: string) {
    setActionLoading(true)
    try {
      await api.post('/api/online-orders', { orderId, action })
      toast.success(`Order ${action.toLowerCase().replace('_', ' ')}`)
      setSelected(null)
      fetchOrders()
    } catch {
      toast.error('Failed to update order')
    } finally {
      setActionLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold tracking-tight">Online Orders</h2>
          {pendingCount > 0 && (
            <Badge className="bg-rose-500/15 text-rose-500 border-rose-500/30 text-[10px] animate-pulse">
              {pendingCount} pending
            </Badge>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
            <div className="flex-1 relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search order number / customer..." className="pl-8 h-9 text-sm" />
            </div>
            <div className="flex gap-1 flex-wrap">
              {['ALL', 'PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'].map(s => (
                <button
                  key={s}
                  onClick={() => setFilter(s)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                    filter === s ? 'bg-primary text-primary-foreground' : 'bg-muted/40 text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {s === 'ALL' ? 'All' : STATUS_CONFIG[s]?.label || s}
                  {s === 'PENDING' && pendingCount > 0 && ` (${pendingCount})`}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Orders list */}
      {loading ? (
        <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)}</div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground">
            <ShoppingBag className="h-10 w-10 mb-2 opacity-40" />
            No online orders yet.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((order, i) => {
            const config = STATUS_CONFIG[order.status] || STATUS_CONFIG.PENDING
            const Icon = config.icon
            return (
              <motion.div
                key={order.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.02, 0.1) }}
              >
                <Card className="cursor-pointer hover:border-primary/40 transition-all" onClick={() => setSelected(order)}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${config.color}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold">{order.orderNumber}</div>
                          <div className="text-xs text-muted-foreground">{order.customerName} — {order.customerPhone}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="text-sm font-bold">{formatNGN(order.total)}</div>
                          <div className="text-[10px] text-muted-foreground">{order.items.length} items</div>
                        </div>
                        <Badge variant="outline" className={`text-[10px] ${config.color}`}>
                          {config.label}
                        </Badge>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )
          })}
        </div>
      )}

      {/* Order detail drawer */}
      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4" />
                  {selected.orderNumber}
                </SheetTitle>
                <div className="text-xs text-muted-foreground">
                  {formatDateTime(selected.createdAt)}
                </div>
              </SheetHeader>

              <div className="px-4 pb-6 space-y-4">
                {/* Status badge */}
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={`text-xs ${STATUS_CONFIG[selected.status]?.color || ''}`}>
                    {STATUS_CONFIG[selected.status]?.label || selected.status}
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    {selected.paymentMethod === 'BANK_TRANSFER' ? 'Bank Transfer' : 'Cash on Delivery'}
                  </Badge>
                </div>

                {/* Customer info */}
                <div className="rounded-lg border border-border/40 p-3 space-y-2 text-sm">
                  <div className="font-medium">{selected.customerName}</div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Phone className="h-3 w-3" /> {selected.customerPhone}
                  </div>
                  <div className="flex items-start gap-2 text-muted-foreground">
                    <MapPin className="h-3 w-3 mt-0.5" /> {selected.deliveryAddress}
                  </div>
                  {selected.note && (
                    <div className="text-xs bg-muted/30 rounded p-2 mt-2">{selected.note}</div>
                  )}
                </div>

                {/* Items */}
                <div>
                  <div className="text-[10px] uppercase text-muted-foreground mb-2">Items</div>
                  <div className="rounded-md border border-border/40 overflow-hidden">
                    {selected.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between p-2.5 text-sm border-b border-border/30 last:border-0">
                        <span className="truncate flex-1 pr-2">{item.productName} × {item.quantity}</span>
                        <span className="font-medium">{formatNGN(item.subtotal)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Totals */}
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{formatNGN(selected.subtotal)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Delivery Fee</span><span>{formatNGN(selected.deliveryFee)}</span></div>
                  <div className="flex justify-between font-bold text-base"><span>Total</span><span className="text-primary">{formatNGN(selected.total)}</span></div>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-2 pt-2 border-t">
                  {selected.status === 'PENDING' && (
                    <Button
                      className="w-full bg-emerald-600 hover:bg-emerald-700"
                      disabled={actionLoading}
                      onClick={() => handleAction(selected.id, 'CONFIRM_PAYMENT')}
                    >
                      {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Confirm Payment Received
                    </Button>
                  )}
                  {selected.status === 'PAID' && (
                    <Button
                      className="w-full"
                      disabled={actionLoading}
                      onClick={() => handleAction(selected.id, 'PROCESS')}
                    >
                      {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Package className="h-4 w-4" />}
                      Mark as Processing
                    </Button>
                  )}
                  {selected.status === 'PROCESSING' && (
                    <Button
                      className="w-full"
                      disabled={actionLoading}
                      onClick={() => handleAction(selected.id, 'SHIP')}
                    >
                      {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                      Mark as Shipped
                    </Button>
                  )}
                  {selected.status === 'SHIPPED' && (
                    <Button
                      className="w-full"
                      disabled={actionLoading}
                      onClick={() => handleAction(selected.id, 'DELIVER')}
                    >
                      {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Home className="h-4 w-4" />}
                      Mark as Delivered
                    </Button>
                  )}
                  {selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' && (
                    <Button
                      variant="outline"
                      className="w-full text-rose-500"
                      disabled={actionLoading}
                      onClick={() => handleAction(selected.id, 'CANCEL')}
                    >
                      <XCircle className="h-4 w-4" /> Cancel Order
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}