// Order Tracking Page — shows live order status with timeline
// Public page — no login required (customers track by order number)
'use client'

import * as React from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { motion } from 'framer-motion'
import {
  Store, Package, Truck, CheckCircle2, Clock, MapPin, Phone,
  ArrowLeft, ArrowRight, ShoppingBag, Receipt, Banknote, Landmark,
  Loader2, AlertCircle, Copy,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'
import { formatNGN, formatDateTime } from '@/lib/constants'

interface TrackingEntry {
  status: string
  note: string | null
  createdAt: string
}

interface OrderData {
  orderNumber: string
  status: string
  items: Array<{
    productId: string
    productName: string
    sku: string
    quantity: number
    price: number
    subtotal: number
  }>
  subtotal: number
  deliveryFee: number
  total: number
  customerName: string
  customerPhone: string
  deliveryAddress: string
  paymentMethod: string
  paymentConfirmedAt: string | null
  createdAt: string
  paidAt: string | null
  processedAt: string | null
  shippedAt: string | null
  deliveredAt: string | null
  tracking: TrackingEntry[]
}

// Status timeline steps
const STATUS_STEPS = [
  { key: 'PENDING', label: 'Order Placed', icon: Clock, description: 'We received your order' },
  { key: 'CONFIRMED', label: 'Confirmed', icon: CheckCircle2, description: 'Payment verified, preparing your order' },
  { key: 'PROCESSING', label: 'Processing', icon: Package, description: 'Your order is being packed' },
  { key: 'SHIPPED', label: 'On the Way', icon: Truck, description: 'Your order is out for delivery' },
  { key: 'DELIVERED', label: 'Delivered', icon: CheckCircle2, description: 'Order delivered successfully' },
]

function getStatusIndex(status: string): number {
  const idx = STATUS_STEPS.findIndex((s) => s.key === status)
  return idx >= 0 ? idx : 0
}

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-amber-500/15 text-amber-600 border-amber-500/30',
  CONFIRMED: 'bg-blue-500/15 text-blue-600 border-blue-500/30',
  PROCESSING: 'bg-violet-500/15 text-violet-600 border-violet-500/30',
  SHIPPED: 'bg-cyan-500/15 text-cyan-600 border-cyan-500/30',
  DELIVERED: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30',
  CANCELLED: 'bg-rose-500/15 text-rose-600 border-rose-500/30',
}

export default function TrackOrderPage() {
  const params = useParams()
  const orderNumber = params.orderNumber as string

  const [order, setOrder] = React.useState<OrderData | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  // Fetch order data
  const fetchOrder = React.useCallback(() => {
    setLoading(true)
    fetch(`/api/shop/orders?orderNumber=${encodeURIComponent(orderNumber)}`)
      .then((r) => {
        if (!r.ok) throw new Error('Order not found')
        return r.json()
      })
      .then((data) => {
        if (data.data) {
          setOrder(data.data)
          setError(null)
        } else {
          setError(data.error || 'Order not found')
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [orderNumber])

  React.useEffect(() => {
    fetchOrder()
  }, [fetchOrder])

  // Auto-refresh every 30 seconds (so customer sees live updates)
  React.useEffect(() => {
    const interval = setInterval(fetchOrder, 30000)
    return () => clearInterval(interval)
  }, [fetchOrder])

  function copyOrderNumber() {
    navigator.clipboard.writeText(orderNumber)
    toast.success('Order number copied')
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md text-center"
        >
          <div className="inline-flex h-16 w-16 rounded-2xl bg-rose-500/10 items-center justify-center mb-4">
            <AlertCircle className="h-8 w-8 text-rose-500" />
          </div>
          <h1 className="text-xl font-bold mb-2">Order Not Found</h1>
          <p className="text-sm text-muted-foreground mb-6">
            We couldn't find order <span className="font-mono font-bold">{orderNumber}</span>.
            Please check your order number and try again.
          </p>
          <Link href="/shop/track">
            <Button variant="outline">
              <ArrowLeft className="h-4 w-4 mr-1" /> Try Again
            </Button>
          </Link>
        </motion.div>
      </div>
    )
  }

  const statusIdx = getStatusIndex(order.status)
  const isCancelled = order.status === 'CANCELLED'
  const isDelivered = order.status === 'DELIVERED'
  const isPaid = !!order.paidAt || !!order.paymentConfirmedAt

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b sticky top-0 z-40 bg-background/95 backdrop-blur">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            <Link href="/shop" className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-brand-gradient flex items-center justify-center">
                <Store className="h-4 w-4 text-white" />
              </div>
              <span className="font-bold text-sm">Track Order</span>
            </Link>
            <Link href="/shop/account">
              <Button variant="ghost" size="sm">
                <ShoppingBag className="h-4 w-4 mr-1" /> My Account
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-3xl">
        {/* Order header */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6"
        >
          <div className="flex items-center gap-2 mb-2">
            <Receipt className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-bold">Order Tracking</h1>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={copyOrderNumber}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted/60 text-sm font-mono font-medium hover:bg-muted transition-colors"
            >
              {order.orderNumber}
              <Copy className="h-3 w-3 text-muted-foreground" />
            </button>
            <Badge variant="outline" className={`text-xs ${STATUS_COLORS[order.status] || ''}`}>
              {order.status.replace(/_/g, ' ')}
            </Badge>
            <span className="text-xs text-muted-foreground">
              Placed on {formatDateTime(order.createdAt)}
            </span>
          </div>
        </motion.div>

        {/* Status Timeline */}
        {!isCancelled && (
          <Card className="mb-6">
            <CardContent className="p-6">
              <h2 className="text-sm font-bold mb-6">Order Status</h2>

              {/* Vertical timeline for mobile, horizontal for desktop */}
              <div className="hidden md:block">
                {/* Horizontal timeline */}
                <div className="flex items-center justify-between">
                  {STATUS_STEPS.map((step, i) => {
                    const Icon = step.icon
                    const completed = i <= statusIdx
                    const current = i === statusIdx
                    return (
                      <React.Fragment key={step.key}>
                        <div className="flex flex-col items-center gap-2 w-32">
                          <motion.div
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ delay: i * 0.1 }}
                            className={`h-12 w-12 rounded-full flex items-center justify-center transition-all duration-300 ${
                              completed
                                ? 'bg-brand-gradient text-white'
                                : 'bg-muted text-muted-foreground'
                            } ${current ? 'ring-4 ring-primary/20 ring-offset-2 ring-offset-background' : ''}`}
                          >
                            <Icon className="h-5 w-5" />
                          </motion.div>
                          <div className="text-center">
                            <div className={`text-xs font-medium ${completed ? 'text-foreground' : 'text-muted-foreground'}`}>
                              {step.label}
                            </div>
                            {current && (
                              <div className="text-[10px] text-muted-foreground mt-0.5">
                                {step.description}
                              </div>
                            )}
                          </div>
                        </div>
                        {i < STATUS_STEPS.length - 1 && (
                          <div className="flex-1 h-1 mx-2 rounded-full overflow-hidden bg-muted">
                            <motion.div
                              initial={{ width: '0%' }}
                              animate={{ width: i < statusIdx ? '100%' : '0%' }}
                              transition={{ duration: 0.5, delay: i * 0.1 }}
                              className="h-full bg-brand-gradient"
                            />
                          </div>
                        )}
                      </React.Fragment>
                    )
                  })}
                </div>
              </div>

              {/* Mobile vertical timeline */}
              <div className="md:hidden space-y-0">
                {STATUS_STEPS.map((step, i) => {
                  const Icon = step.icon
                  const completed = i <= statusIdx
                  const current = i === statusIdx
                  return (
                    <div key={step.key} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <div className={`h-10 w-10 rounded-full flex items-center justify-center transition-all ${
                          completed ? 'bg-brand-gradient text-white' : 'bg-muted text-muted-foreground'
                        } ${current ? 'ring-2 ring-primary/20 ring-offset-2 ring-offset-background' : ''}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                        {i < STATUS_STEPS.length - 1 && (
                          <div className={`w-0.5 h-8 ${i < statusIdx ? 'bg-brand-gradient' : 'bg-muted'}`} />
                        )}
                      </div>
                      <div className="pb-4">
                        <div className={`text-sm font-medium ${completed ? 'text-foreground' : 'text-muted-foreground'}`}>
                          {step.label}
                        </div>
                        {current && (
                          <div className="text-xs text-muted-foreground mt-0.5">
                            {step.description}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Auto-refresh indicator */}
              <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-muted-foreground">
                <div className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live — auto-refreshes every 30 seconds
              </div>
            </CardContent>
          </Card>
        )}

        {/* Cancelled notice */}
        {isCancelled && (
          <Card className="mb-6 border-rose-500/30">
            <CardContent className="p-6 text-center">
              <AlertCircle className="h-10 w-10 text-rose-500 mx-auto mb-2" />
              <h2 className="text-lg font-bold text-rose-500">Order Cancelled</h2>
              <p className="text-sm text-muted-foreground mt-1">
                This order has been cancelled. Please contact us if you have questions.
              </p>
            </CardContent>
          </Card>
        )}

        <div className="grid md:grid-cols-2 gap-6">
          {/* Left: Order items + delivery */}
          <div className="space-y-4">
            {/* Order items */}
            <Card>
              <CardContent className="p-4">
                <h2 className="text-sm font-bold mb-3 flex items-center gap-2">
                  <Package className="h-4 w-4 text-primary" /> Items ({order.items.length})
                </h2>
                <div className="space-y-2">
                  {order.items.map((item, i) => (
                    <div key={i} className="flex items-start gap-3 py-2 border-b last:border-0">
                      <div className="h-10 w-10 rounded bg-muted/30 flex items-center justify-center shrink-0">
                        <Package className="h-5 w-5 text-muted-foreground/40" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium line-clamp-1">{item.productName}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.quantity} × {formatNGN(item.price)}
                        </div>
                      </div>
                      <div className="text-sm font-semibold shrink-0">
                        {formatNGN(item.subtotal)}
                      </div>
                    </div>
                  ))}
                </div>

                <Separator className="my-3" />

                {/* Totals */}
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>{formatNGN(order.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Delivery Fee</span>
                    <span>
                      {order.deliveryFee > 0
                        ? formatNGN(order.deliveryFee)
                        : <span className="text-xs text-muted-foreground">To be set by store</span>}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t font-bold text-base">
                    <span>Total</span>
                    <span className="text-primary">{formatNGN(order.total)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Delivery details */}
            <Card>
              <CardContent className="p-4">
                <h2 className="text-sm font-bold mb-3">Delivery Details</h2>
                <div className="space-y-2 text-sm">
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                    <span>{order.deliveryAddress}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span>{order.customerPhone}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right: Payment + tracking history */}
          <div className="space-y-4">
            {/* Payment */}
            <Card>
              <CardContent className="p-4">
                <h2 className="text-sm font-bold mb-3">Payment</h2>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Method</span>
                    <div className="flex items-center gap-1.5">
                      {order.paymentMethod === 'BANK_TRANSFER' && <Landmark className="h-4 w-4" />}
                      {order.paymentMethod === 'CASH' && <Banknote className="h-4 w-4" />}
                      <span className="text-sm font-medium">{order.paymentMethod.replace(/_/g, ' ')}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Status</span>
                    {isPaid ? (
                      <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600">
                        Paid
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600">
                        Pending Payment
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Bank details for unpaid bank transfer */}
                {order.paymentMethod === 'BANK_TRANSFER' && !isPaid && (
                  <div className="mt-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
                    <div className="text-xs font-medium text-amber-600 mb-2">Transfer to this account:</div>
                    <div className="space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Account Name</span>
                        <span className="font-medium">GROX SHOPPING STORE</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Account Number</span>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText('5153278123')
                            toast.success('Account number copied')
                          }}
                          className="font-bold text-primary flex items-center gap-1"
                        >
                          5153278123 <Copy className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Bank</span>
                        <span className="font-medium">MONIE POINT</span>
                      </div>
                    </div>
                    <div className="mt-2 text-xs text-amber-600">
                      Amount to transfer: <strong>{formatNGN(order.total)}</strong>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Tracking history */}
            <Card>
              <CardContent className="p-4">
                <h2 className="text-sm font-bold mb-3">Tracking History</h2>
                <div className="space-y-0">
                  {order.tracking.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">
                      No tracking updates yet
                    </p>
                  ) : (
                    order.tracking.map((entry, i) => {
                      const stepInfo = STATUS_STEPS.find((s) => s.key === entry.status)
                      const Icon = stepInfo?.icon || Clock
                      return (
                        <div key={i} className="flex gap-3">
                          <div className="flex flex-col items-center">
                            <div className={`h-8 w-8 rounded-full flex items-center justify-center ${
                              i === 0 ? 'bg-brand-gradient text-white' : 'bg-muted/60 text-muted-foreground'
                            }`}>
                              <Icon className="h-4 w-4" />
                            </div>
                            {i < order.tracking.length - 1 && (
                              <div className="w-0.5 h-6 bg-muted" />
                            )}
                          </div>
                          <div className="pb-3">
                            <div className="text-sm font-medium">
                              {stepInfo?.label || entry.status.replace(/_/g, ' ')}
                            </div>
                            {entry.note && (
                              <div className="text-xs text-muted-foreground">{entry.note}</div>
                            )}
                            <div className="text-[10px] text-muted-foreground mt-0.5">
                              {formatDateTime(entry.createdAt)}
                            </div>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Footer actions */}
        <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/shop">
            <Button variant="outline" className="w-full sm:w-auto">
              <ArrowLeft className="h-4 w-4 mr-1" /> Continue Shopping
            </Button>
          </Link>
          <Link href="/shop/account">
            <Button className="bg-brand-gradient text-white border-0 w-full sm:w-auto">
              <ShoppingBag className="h-4 w-4 mr-1" /> View All Orders
            </Button>
          </Link>
        </div>

        {/* Contact */}
        <div className="mt-8 text-center text-xs text-muted-foreground">
          Questions about your order?{' '}
          <a
            href="https://wa.me/2347076240239"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary font-medium hover:underline"
          >
            Chat with us on WhatsApp
          </a>
        </div>
      </main>
    </div>
  )
}