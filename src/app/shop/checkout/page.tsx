// Grox Shopping Store — Checkout page (with inline login/register)
'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion } from 'framer-motion'
import {
  Store, ShoppingBag, Package, MapPin, Phone, User, ArrowLeft,
  ArrowRight, Loader2, Banknote, Landmark, CheckCircle2, Lock,
  LogIn, UserPlus,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'
import { formatNGN } from '@/lib/constants'

interface CartItem {
  productId: string
  name: string
  price: number
  quantity: number
  image: string | null
}

const CART_KEY = 'grox-cart'
const TOKEN_KEY = 'grox_customer_token'

export default function CheckoutPage() {
  const router = useRouter()
  const [cart, setCart] = React.useState<CartItem[]>([])
  const [loading, setLoading] = React.useState(true)
  const [submitting, setSubmitting] = React.useState(false)

  // Auth state
  const [loggedIn, setLoggedIn] = React.useState(false)
  const [customerInfo, setCustomerInfo] = React.useState<{ name: string; phone: string } | null>(null)

  // Inline auth form
  const [authMode, setAuthMode] = React.useState<'login' | 'register'>('login')
  const [authName, setAuthName] = React.useState('')
  const [authPhone, setAuthPhone] = React.useState('')
  const [authPassword, setAuthPassword] = React.useState('')
  const [authLoading, setAuthLoading] = React.useState(false)

  // Order form
  const [deliveryAddress, setDeliveryAddress] = React.useState('')
  const [customerPhone, setCustomerPhone] = React.useState('')
  const [customerName, setCustomerName] = React.useState('')
  const [paymentMethod, setPaymentMethod] = React.useState('BANK_TRANSFER')
  const [note, setNote] = React.useState('')

  // Load cart + check auth on mount
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(CART_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCart(parsed)
        }
      }
    } catch {
      localStorage.removeItem(CART_KEY)
    }

    // Check if already logged in
    const token = localStorage.getItem(TOKEN_KEY)
    if (token) {
      verifyToken(token)
    }
    setLoading(false)
  }, [])

  function verifyToken(token: string) {
    fetch('/api/shop/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.data) {
          setLoggedIn(true)
          setCustomerInfo(data.data)
          setCustomerName(data.data.name || '')
          setCustomerPhone(data.data.phone || '')
        } else {
          localStorage.removeItem(TOKEN_KEY)
        }
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY)
      })
  }

  function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    setAuthLoading(true)

    const endpoint = authMode === 'login' ? '/api/shop/auth/login' : '/api/shop/auth/register'
    const body = authMode === 'login'
      ? { phone: authPhone, password: authPassword }
      : { name: authName, phone: authPhone, password: authPassword }

    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.token) {
          localStorage.setItem(TOKEN_KEY, data.token)
          setLoggedIn(true)
          setCustomerInfo(data.customer)
          setCustomerName(data.customer.name || authName)
          setCustomerPhone(data.customer.phone || authPhone)
          toast.success(authMode === 'login' ? 'Welcome back!' : 'Account created!')
        } else {
          toast.error(data.error || 'Authentication failed')
        }
      })
      .catch(() => toast.error('Network error'))
      .finally(() => setAuthLoading(false))
  }

  const subtotal = cart.reduce((a, c) => a + c.price * c.quantity, 0)
  const total = subtotal

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    if (cart.length === 0) {
      toast.error('Your cart is empty')
      return
    }
    if (!deliveryAddress.trim()) {
      toast.error('Delivery address is required')
      return
    }

    const token = localStorage.getItem(TOKEN_KEY)
    if (!token) {
      toast.error('Please login first')
      return
    }

    setSubmitting(true)

    fetch('/api/shop/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        items: cart.map((c) => ({
          productId: c.productId,
          quantity: c.quantity,
          price: c.price,
        })),
        deliveryAddress: deliveryAddress.trim(),
        paymentMethod,
        note: note.trim() || null,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.data) {
          localStorage.removeItem(CART_KEY)
          toast.success('Order placed successfully!')
          router.push(`/shop/track/${data.data.orderNumber}`)
        } else {
          if (data.error?.includes('login')) {
            toast.error('Session expired. Please login again.')
            setLoggedIn(false)
            localStorage.removeItem(TOKEN_KEY)
          } else {
            toast.error(data.error || 'Failed to place order')
          }
        }
      })
      .catch(() => toast.error('Network error'))
      .finally(() => setSubmitting(false))
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (cart.length === 0) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md text-center"
        >
          <div className="inline-flex h-16 w-16 rounded-2xl bg-muted/40 items-center justify-center mb-4">
            <Package className="h-8 w-8 text-muted-foreground/60" />
          </div>
          <h1 className="text-xl font-bold mb-2">Your cart is empty</h1>
          <p className="text-sm text-muted-foreground mb-6">
            Add some products to your cart before checking out.
          </p>
          <Link href="/shop">
            <Button className="bg-brand-gradient text-white border-0">
              Browse Products <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </Link>
        </motion.div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b sticky top-0 z-40 bg-background/95 backdrop-blur">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            <Link href="/shop" className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-brand-gradient flex items-center justify-center">
                <Store className="h-4 w-4 text-white" />
              </div>
              <span className="font-bold text-sm">Checkout</span>
            </Link>
            <Link href="/shop">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4 mr-1" /> Back to shop
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-4xl">
        <div className="grid md:grid-cols-2 gap-6">
          {/* Left: Auth + Delivery form */}
          <div>
            {/* === STEP 1: LOGIN / REGISTER (inline) === */}
            {!loggedIn && (
              <Card className="mb-4">
                <CardContent className="p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <Lock className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-bold">
                      {authMode === 'login' ? 'Login to continue' : 'Create account to continue'}
                    </h3>
                  </div>

                  {/* Mode toggle */}
                  <div className="flex gap-2 mb-4 p-1 rounded-lg bg-muted/40">
                    <button
                      onClick={() => setAuthMode('login')}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        authMode === 'login' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5" /> Login
                    </button>
                    <button
                      onClick={() => setAuthMode('register')}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        authMode === 'register' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                      }`}
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Register
                    </button>
                  </div>

                  <form onSubmit={handleAuth} className="space-y-3">
                    {authMode === 'register' && (
                      <div>
                        <Label className="text-xs">Full Name</Label>
                        <div className="relative mt-1">
                          <User className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            value={authName}
                            onChange={(e) => setAuthName(e.target.value)}
                            className="pl-9 h-9"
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
                          value={authPhone}
                          onChange={(e) => setAuthPhone(e.target.value)}
                          className="pl-9 h-9"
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
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          className="pl-9 h-9"
                          placeholder="••••••••"
                          required
                        />
                      </div>
                    </div>
                    <Button type="submit" className="w-full bg-brand-gradient text-white border-0" disabled={authLoading}>
                      {authLoading ? 'Please wait...' : (authMode === 'login' ? 'Login' : 'Create Account')}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* === STEP 2: DELIVERY DETAILS (only if logged in) === */}
            {loggedIn && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <span className="text-sm text-muted-foreground">
                    Logged in as <strong>{customerInfo?.name}</strong>
                  </span>
                </div>

                <h2 className="text-lg font-bold mb-4">Delivery Details</h2>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <Card>
                    <CardContent className="p-4 space-y-3">
                      <div>
                        <Label className="text-xs">Delivery Address *</Label>
                        <div className="relative mt-1">
                          <MapPin className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
                          <textarea
                            value={deliveryAddress}
                            onChange={(e) => setDeliveryAddress(e.target.value)}
                            placeholder="House number, street name, area, city, state"
                            className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-input bg-background resize-none"
                            rows={3}
                            required
                          />
                        </div>
                      </div>

                      <div>
                        <Label className="text-xs">Phone Number</Label>
                        <div className="relative mt-1">
                          <Phone className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            className="pl-9 h-9"
                            placeholder="08012345678"
                          />
                        </div>
                      </div>

                      <div>
                        <Label className="text-xs">Name</Label>
                        <div className="relative mt-1">
                          <User className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            className="pl-9 h-9"
                            placeholder="Your name"
                          />
                        </div>
                      </div>

                      <div>
                        <Label className="text-xs">Note (optional)</Label>
                        <Input
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="Any special instructions?"
                        />
                      </div>
                    </CardContent>
                  </Card>

                  {/* Payment method */}
                  <Card>
                    <CardContent className="p-4">
                      <Label className="text-xs block mb-3">Payment Method</Label>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('BANK_TRANSFER')}
                          className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                            paymentMethod === 'BANK_TRANSFER'
                              ? 'border-primary bg-primary/5'
                              : 'border-input hover:bg-muted/40'
                          }`}
                        >
                          <Landmark className="h-5 w-5 text-muted-foreground" />
                          <div className="text-left flex-1">
                            <div className="text-sm font-medium">Bank Transfer</div>
                            <div className="text-xs text-muted-foreground">
                              GROX SHOPPING STORE · 5153278123 · MONIE POINT
                            </div>
                          </div>
                          {paymentMethod === 'BANK_TRANSFER' && (
                            <CheckCircle2 className="h-5 w-5 text-primary" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setPaymentMethod('CASH')}
                          className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                            paymentMethod === 'CASH'
                              ? 'border-primary bg-primary/5'
                              : 'border-input hover:bg-muted/40'
                          }`}
                        >
                          <Banknote className="h-5 w-5 text-muted-foreground" />
                          <div className="text-left flex-1">
                            <div className="text-sm font-medium">Cash on Delivery</div>
                            <div className="text-xs text-muted-foreground">
                              Pay with cash when your order arrives
                            </div>
                          </div>
                          {paymentMethod === 'CASH' && (
                            <CheckCircle2 className="h-5 w-5 text-primary" />
                          )}
                        </button>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Bank details */}
                  {paymentMethod === 'BANK_TRANSFER' && (
                    <Card>
                      <CardContent className="p-4">
                        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-3">
                          Bank Details
                        </div>
                        <div className="space-y-1 text-sm">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Account Name</span>
                            <span className="font-medium">GROX SHOPPING STORE</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Account Number</span>
                            <span className="font-bold text-primary">5153278123</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Bank</span>
                            <span className="font-medium">MONIE POINT</span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </form>
              </motion.div>
            )}
          </div>

          {/* Right: Order summary (always visible) */}
          <div>
            <h2 className="text-lg font-bold mb-4">Order Summary</h2>
            <Card className="sticky top-20">
              <CardContent className="p-4">
                <div className="space-y-3 mb-4">
                  {cart.map((item) => (
                    <div key={item.productId} className="flex items-center gap-3">
                      <div className="h-12 w-12 rounded bg-muted/30 overflow-hidden shrink-0">
                        {item.image ? (
                          <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Package className="h-5 w-5 text-muted-foreground/40" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium line-clamp-1">{item.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.quantity} × {formatNGN(item.price)}
                        </div>
                      </div>
                      <div className="text-sm font-semibold">
                        {formatNGN(item.price * item.quantity)}
                      </div>
                    </div>
                  ))}
                </div>

                <Separator className="my-3" />

                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-medium">{formatNGN(subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Delivery Fee</span>
                    <span className="text-muted-foreground text-xs">Set by store</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t">
                    <span className="font-bold">Total</span>
                    <span className="font-bold text-primary text-lg">{formatNGN(total)}</span>
                  </div>
                </div>

                {loggedIn ? (
                  <Button
                    onClick={handleSubmit}
                    className="w-full mt-4 bg-brand-gradient text-white border-0"
                    disabled={submitting || !deliveryAddress.trim()}
                  >
                    {submitting ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Placing order...</>
                    ) : (
                      <>Place Order <ArrowRight className="h-4 w-4 ml-1" /></>
                    )}
                  </Button>
                ) : (
                  <div className="mt-4 p-3 rounded-lg bg-amber-500/10 text-xs text-amber-600 text-center">
                    Please login or register above to place your order
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  )
}