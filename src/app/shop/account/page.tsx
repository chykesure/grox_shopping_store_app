// Customer Account Portal — login/register + order tracking with timeline
'use client'

import * as React from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import {
  Store, User, Phone, Lock, ShoppingBag, Package, Truck, CheckCircle2,
  Clock, MapPin, ArrowRight, LogOut, UserPlus, LogIn,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'
import { formatNGN, formatDateTime } from '@/lib/constants'

interface CustomerInfo {
  id: string
  name: string
  phone: string
  email: string | null
  address: string | null
  currentBalance: number
  loyaltyPoints: number
  tier: string
}

interface OnlineOrder {
  id: string
  orderNumber: string
  status: string
  paymentStatus: string
  total: number
  deliveryFee: number
  subtotal: number
  customerAddress: string | null
  createdAt: string
  items: string
}

const TOKEN_KEY = 'grox_customer_token'

// Order status timeline steps
const STATUS_STEPS = [
  { key: 'PENDING', label: 'Order Placed', icon: Clock },
  { key: 'CONFIRMED', label: 'Confirmed', icon: CheckCircle2 },
  { key: 'PROCESSING', label: 'Processing', icon: Package },
  { key: 'SHIPPED', label: 'Shipped', icon: Truck },
  { key: 'DELIVERED', label: 'Delivered', icon: CheckCircle2 },
]

function getStatusIndex(status: string): number {
  const idx = STATUS_STEPS.findIndex((s) => s.key === status)
  return idx >= 0 ? idx : 0
}

export default function AccountPage() {
  const [token, setToken] = React.useState<string | null>(null)
  const [customer, setCustomer] = React.useState<CustomerInfo | null>(null)
  const [orders, setOrders] = React.useState<OnlineOrder[]>([])
  const [loading, setLoading] = React.useState(true)

  // Auth form state
  const [mode, setMode] = React.useState<'login' | 'register'>('login')
  const [name, setName] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [address, setAddress] = React.useState('')
  const [authLoading, setAuthLoading] = React.useState(false)

  // Load token on mount and verify
  React.useEffect(() => {
    const saved = localStorage.getItem(TOKEN_KEY)
    if (saved) {
      setToken(saved)
      fetch('/api/shop/auth/me', {
        headers: { Authorization: `Bearer ${saved}` },
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.data) {
            setCustomer(data.data)
            return fetch('/api/shop/orders', {
              headers: { Authorization: `Bearer ${saved}` },
            })
              .then((r) => r.json())
              .then((orderData) => setOrders(orderData.data || []))
          } else {
            localStorage.removeItem(TOKEN_KEY)
            setToken(null)
          }
        })
        .catch(() => {
          localStorage.removeItem(TOKEN_KEY)
          setToken(null)
        })
        .finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [])

  // Auto-refresh orders every 30 seconds (live status updates)
  React.useEffect(() => {
    if (!customer) return
    const token = localStorage.getItem('grox_customer_token')
    if (!token) return

    const interval = setInterval(() => {
      fetch('/api/shop/orders', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.data) {
            setOrders(data.data)
          }
        })
        .catch(() => { })
    }, 30000) // 30 seconds

    return () => clearInterval(interval)
  }, [customer])

  function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    setAuthLoading(true)

    const endpoint = mode === 'login' ? '/api/shop/auth/login' : '/api/shop/auth/register'
    const body =
      mode === 'login'
        ? { phone, password }
        : { name, phone, password, email, address }

    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.token) {
          localStorage.setItem(TOKEN_KEY, data.token)
          setToken(data.token)
          setCustomer(data.customer)
          toast.success(mode === 'login' ? 'Welcome back!' : 'Account created!')
          fetch('/api/shop/orders', {
            headers: { Authorization: `Bearer ${data.token}` },
          })
            .then((r) => r.json())
            .then((orderData) => setOrders(orderData.data || []))
        } else {
          toast.error(data.error || 'Authentication failed')
        }
      })
      .catch(() => toast.error('Network error'))
      .finally(() => setAuthLoading(false))
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY)
    setToken(null)
    setCustomer(null)
    setOrders([])
    toast.success('Logged out')
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    )
  }

  // Not logged in — show login/register form
  if (!customer) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md"
        >
          <div className="text-center mb-6">
            <Link href="/shop" className="inline-flex items-center gap-2 mb-4">
              <div className="h-10 w-10 rounded-lg bg-brand-gradient flex items-center justify-center">
                <Store className="h-5 w-5 text-white" />
              </div>
            </Link>
            <h1 className="text-2xl font-bold">
              {mode === 'login' ? 'Welcome Back' : 'Create Account'}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {mode === 'login'
                ? 'Log in to track your orders'
                : 'Register to start shopping and track orders'}
            </p>
          </div>

          <Card>
            <CardContent className="p-6">
              {/* Mode toggle */}
              <div className="flex gap-2 mb-6 p-1 rounded-lg bg-muted/40">
                <button
                  onClick={() => setMode('login')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-sm font-medium transition-colors ${mode === 'login' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                    }`}
                >
                  <LogIn className="h-4 w-4" /> Login
                </button>
                <button
                  onClick={() => setMode('register')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-sm font-medium transition-colors ${mode === 'register' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                    }`}
                >
                  <UserPlus className="h-4 w-4" /> Register
                </button>
              </div>

              <form onSubmit={handleAuth} className="space-y-3">
                {mode === 'register' && (
                  <div>
                    <Label className="text-xs">Full Name</Label>
                    <div className="relative mt-1">
                      <User className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="pl-9"
                        placeholder="John Doe"
                        required
                      />
                    </div>
                  </div>
                )}
                <div>
                  <Label className="text-xs">Phone Number</Label>
                  <div className="relative mt-1">
                    <Phone className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="pl-9"
                      placeholder="08012345678"
                      required
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Password</Label>
                  <div className="relative mt-1">
                    <Lock className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9"
                      placeholder="••••••••"
                      required
                    />
                  </div>
                </div>
                {mode === 'register' && (
                  <>
                    <div>
                      <Label className="text-xs">Email (optional)</Label>
                      <Input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="john@example.com"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Delivery Address (optional)</Label>
                      <Input
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="House 12, Street Name, City"
                      />
                    </div>
                  </>
                )}
                <Button
                  type="submit"
                  className="w-full bg-brand-gradient text-white border-0"
                  disabled={authLoading}
                >
                  {authLoading
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Login'
                      : 'Create Account'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="text-center mt-4">
            <Link href="/shop" className="text-xs text-muted-foreground hover:text-foreground">
              ← Continue shopping
            </Link>
          </div>
        </motion.div>
      </div>
    )
  }

  // Logged in — show account dashboard with orders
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
              <span className="font-bold text-sm">My Account</span>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4 mr-1.5" /> Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-4xl">
        {/* Welcome card */}
        <Card className="mb-6">
          <CardContent className="p-6">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-xl font-bold">Welcome, {customer.name}</h1>
                <div className="flex items-center gap-3 mt-2 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" /> {customer.phone}
                  </span>
                  {customer.email && <span>{customer.email}</span>}
                </div>
                {customer.address && (
                  <div className="flex items-center gap-1 mt-1 text-sm text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" /> {customer.address}
                  </div>
                )}
              </div>
              <div className="text-right">
                <Badge className="mb-2">{customer.tier} Member</Badge>
                <div className="text-sm text-muted-foreground">
                  {customer.loyaltyPoints} loyalty points
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Orders */}
        <div>
          <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-primary" /> My Orders ({orders.length})
          </h2>

          {orders.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <ShoppingBag className="h-12 w-12 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-sm text-muted-foreground">No orders yet</p>
                <Link href="/shop">
                  <Button className="mt-4 bg-brand-gradient text-white border-0">
                    Start Shopping <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const statusIdx = getStatusIndex(order.status)
                let items: Array<{ name?: string; productName?: string }> = []
                try {
                  items = JSON.parse(order.items)
                } catch { }

                return (
                  <Card key={order.id}>
                    <CardContent className="p-5">
                      {/* Order header */}
                      <div className="flex items-start justify-between mb-4">
                        <div>
                          <div className="font-bold text-sm">
                            Order #{order.orderNumber}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {formatDateTime(order.createdAt)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-primary">
                            {formatNGN(order.total)}
                          </div>
                          <div className="text-xs">
                            {order.paymentStatus === 'PAID' ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-emerald-500/10 text-emerald-600"
                              >
                                Paid
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-amber-500/10 text-amber-600"
                              >
                                Unpaid
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Status timeline */}
                      <div className="flex items-center justify-between mb-4 px-2">
                        {STATUS_STEPS.map((step, i) => {
                          const Icon = step.icon
                          const completed = i <= statusIdx
                          const current = i === statusIdx
                          return (
                            <React.Fragment key={step.key}>
                              <div className="flex flex-col items-center gap-1">
                                <div
                                  className={`h-8 w-8 rounded-full flex items-center justify-center transition-colors ${completed
                                      ? 'bg-brand-gradient text-white'
                                      : 'bg-muted text-muted-foreground'
                                    } ${current
                                      ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                                      : ''
                                    }`}
                                >
                                  <Icon className="h-4 w-4" />
                                </div>
                                <span
                                  className={`text-[10px] ${completed
                                      ? 'text-foreground font-medium'
                                      : 'text-muted-foreground'
                                    }`}
                                >
                                  {step.label}
                                </span>
                              </div>
                              {i < STATUS_STEPS.length - 1 && (
                                <div
                                  className={`flex-1 h-0.5 mx-1 ${i < statusIdx ? 'bg-brand-gradient' : 'bg-muted'
                                    }`}
                                />
                              )}
                            </React.Fragment>
                          )
                        })}
                      </div>

                      <Separator className="my-3" />

                      {/* Order items summary */}
                      <div className="text-xs text-muted-foreground">
                        {items.length} item{items.length !== 1 ? 's' : ''} · Subtotal:{' '}
                        {formatNGN(order.subtotal)}
                        {order.deliveryFee > 0 &&
                          ` · Delivery: ${formatNGN(order.deliveryFee)}`}
                      </div>

                      {/* Delivery address */}
                      {order.customerAddress && (
                        <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                          <MapPin className="h-3 w-3" /> {order.customerAddress}
                        </div>
                      )}

                      {/* Track link */}
                      <Link href={`/shop/track/${order.orderNumber}`}>
                        <Button variant="outline" size="sm" className="mt-3 w-full">
                          Track Order <ArrowRight className="h-3.5 w-3.5 ml-1" />
                        </Button>
                      </Link>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}