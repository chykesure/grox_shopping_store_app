'use client'

import * as React from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  Store, ArrowLeft, Package, CheckCircle2, Clock,
  Truck, Home, XCircle, Phone, MapPin, Search,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatNGN, formatDateTime } from '@/lib/constants'

const STATUS_STEPS = ['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED']
const STATUS_ICONS: Record<string, any> = {
  PENDING: Clock, PAID: CheckCircle2, PROCESSING: Package, SHIPPED: Truck, DELIVERED: Home, CANCELLED: XCircle,
}
const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Order Placed', PAID: 'Payment Confirmed', PROCESSING: 'Being Prepared',
  SHIPPED: 'Out for Delivery', DELIVERED: 'Delivered', CANCELLED: 'Cancelled',
}

export default function TrackOrderPage() {
  const params = useParams()
  const router = useRouter()
  const [orderNumber, setOrderNumber] = React.useState(params.orderNumber as string || '')
  const [searchInput, setSearchInput] = React.useState('')
  const [order, setOrder] = React.useState<any>(null)
  const [loading, setLoading] = React.useState(false)
  const [searched, setSearched] = React.useState(false)

  React.useEffect(() => {
    if (params.orderNumber) {
      setSearchInput(params.orderNumber as string)
      trackOrder(params.orderNumber as string)
    }
  }, [params.orderNumber])

  async function trackOrder(num: string) {
    setLoading(true)
    setSearched(true)
    try {
      const res = await fetch(`/api/shop/orders?orderNumber=${encodeURIComponent(num)}`)
      const data = await res.json()
      if (res.ok && data.data) {
        setOrder(data.data)
      } else {
        setOrder(null)
      }
    } catch {
      setOrder(null)
    } finally {
      setLoading(false)
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (searchInput.trim()) {
      router.push(`/shop/track/${encodeURIComponent(searchInput.trim())}`)
    }
  }

  const currentStepIndex = order ? STATUS_STEPS.indexOf(order.status) : -1
  const isCancelled = order?.status === 'CANCELLED'

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/40 glass-strong">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => router.push('/shop')}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-brand-gradient flex items-center justify-center">
              <Store className="h-4 w-4 text-white" />
            </div>
            <span className="font-bold text-sm">Track Your Order</span>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        {/* Search */}
        <form onSubmit={handleSearch} className="flex gap-2 mb-6">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Enter your order number (e.g. ORD-20261011-001)"
              className="pl-9"
            />
          </div>
          <Button type="submit">Track</Button>
        </form>

        {loading && (
          <div className="space-y-3">
            <Skeleton className="h-32 rounded-lg" />
            <Skeleton className="h-64 rounded-lg" />
          </div>
        )}

        {!loading && searched && !order && (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Package className="h-12 w-12 text-muted-foreground mb-3" />
              <p className="font-medium">Order not found</p>
              <p className="text-xs text-muted-foreground mt-1">Check your order number and try again</p>
            </CardContent>
          </Card>
        )}

        {!loading && order && (
          <>
            {/* Status timeline */}
            <Card className="mb-4">
              <CardHeader>
                <CardTitle className="text-base flex items-center justify-between">
                  <span>Order: {order.orderNumber}</span>
                  <Badge variant={isCancelled ? 'destructive' : 'default'}>
                    {STATUS_LABELS[order.status]}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {/* Timeline */}
                {!isCancelled ? (
                  <div className="flex items-center justify-between mb-6">
                    {STATUS_STEPS.map((status, i) => {
                      const Icon = STATUS_ICONS[status]
                      const isActive = i <= currentStepIndex
                      const isCurrent = i === currentStepIndex
                      return (
                        <React.Fragment key={status}>
                          <div className="flex flex-col items-center gap-1">
                            <div className={`h-10 w-10 rounded-full flex items-center justify-center transition-all ${
                              isActive ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                            } ${isCurrent ? 'ring-4 ring-primary/20 animate-pulse' : ''}`}>
                              <Icon className="h-4 w-4" />
                            </div>
                            <span className={`text-[9px] text-center ${isActive ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
                              {STATUS_LABELS[status]}
                            </span>
                            {order.status === status && order[`${status.toLowerCase()}At`] && (
                              <span className="text-[8px] text-muted-foreground">
                                {new Date(order[`${status.toLowerCase()}At`]).toLocaleString('en-NG', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}
                              </span>
                            )}
                          </div>
                          {i < STATUS_STEPS.length - 1 && (
                            <div className={`h-1 flex-1 rounded ${i < currentStepIndex ? 'bg-primary' : 'bg-muted'}`} />
                          )}
                        </React.Fragment>
                      )
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col items-center py-6">
                    <XCircle className="h-12 w-12 text-rose-500 mb-2" />
                    <p className="font-medium">This order was cancelled</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Order details */}
            <div className="grid sm:grid-cols-2 gap-4">
              {/* Items */}
              <Card>
                <CardHeader><CardTitle className="text-sm">Items Ordered</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {order.items.map((item: any, i: number) => (
                    <div key={i} className="flex justify-between text-sm">
                      <span className="truncate flex-1 pr-2">{item.productName} × {item.quantity}</span>
                      <span className="font-medium">{formatNGN(item.subtotal)}</span>
                    </div>
                  ))}
                  <div className="border-t pt-2 space-y-1">
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Subtotal</span><span>{formatNGN(order.subtotal)}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-muted-foreground">Delivery</span><span>{formatNGN(order.deliveryFee)}</span></div>
                    <div className="flex justify-between font-bold"><span>Total</span><span className="text-primary">{formatNGN(order.total)}</span></div>
                  </div>
                </CardContent>
              </Card>

              {/* Delivery info */}
              <Card>
                <CardHeader><CardTitle className="text-sm">Delivery Information</CardTitle></CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div>
                      <div>{order.customerName}</div>
                      <div className="text-muted-foreground">{order.deliveryAddress}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="h-4 w-4 text-muted-foreground" />
                    <span>{order.customerPhone}</span>
                  </div>
                  <div className="border-t pt-2">
                    <span className="text-muted-foreground">Payment: </span>
                    <span className="font-medium">{order.paymentMethod === 'BANK_TRANSFER' ? 'Bank Transfer' : 'Cash on Delivery'}</span>
                    {order.paymentConfirmedAt && (
                      <div className="text-[10px] text-emerald-500 mt-1">✓ Payment confirmed</div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Tracking history */}
            {order.tracking && order.tracking.length > 0 && (
              <Card className="mt-4">
                <CardHeader><CardTitle className="text-sm">Order History</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {order.tracking.map((t: any, i: number) => (
                    <div key={i} className="flex items-start gap-3 text-sm">
                      <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                        {formatDateTime(t.createdAt)}
                      </div>
                      <div>
                        <Badge variant="outline" className="text-[10px]">{STATUS_LABELS[t.status] || t.status}</Badge>
                        {t.note && <div className="text-xs text-muted-foreground mt-0.5">{t.note}</div>}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </>
        )}

        {!searched && !loading && (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Search className="h-12 w-12 text-muted-foreground mb-3" />
              <p className="font-medium">Enter your order number above</p>
              <p className="text-xs text-muted-foreground mt-1">You'll see the status and delivery details</p>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  )
}