'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Store, ArrowLeft, ArrowRight, Loader2, CheckCircle2,
  User, Phone, MapPin, Lock, Package,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'  // ← ADD THIS
import { formatNGN } from '@/lib/constants'

interface CartItem {
  productId: string
  productName: string
  sku: string
  price: number
  quantity: number
}

const CART_KEY = 'grox_shop_cart'
const DELIVERY_FEE = 1000

export default function CheckoutPage() {
  const router = useRouter()
  const [cart, setCart] = React.useState<CartItem[]>([])
  const [step, setStep] = React.useState<'auth' | 'details' | 'confirm'>('auth')
  const [loading, setLoading] = React.useState(false)
  const [placingOrder, setPlacingOrder] = React.useState(false)

  // Auth state
  const [isLoggedIn, setIsLoggedIn] = React.useState(false)
  const [customerName, setCustomerName] = React.useState('')
  const [customerPhone, setCustomerPhone] = React.useState('')
  const [customerAddress, setCustomerAddress] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [isLogin, setIsLogin] = React.useState(false)

  // Order state
  const [deliveryAddress, setDeliveryAddress] = React.useState('')
  const [paymentMethod, setPaymentMethod] = React.useState('BANK_TRANSFER')
  const [note, setNote] = React.useState('')
  const [orderResult, setOrderResult] = React.useState<{ orderNumber: string; total: number; bankDetails?: any } | null>(null)

  // Load cart
  React.useEffect(() => {
    const saved = localStorage.getItem(CART_KEY)
    if (saved) {
      try { setCart(JSON.parse(saved)) } catch {}
    }
  }, [])

  // Check if already logged in
  React.useEffect(() => {
    fetch('/api/shop/auth/me')
      .then(r => r.json())
      .then(data => {
        if (data.data) {
          setIsLoggedIn(true)
          setCustomerName(data.data.name)
          setCustomerPhone(data.data.phone)
          setCustomerAddress(data.data.address || '')
          setDeliveryAddress(data.data.address || '')
          setStep('details')
        }
      })
      .catch(() => {})
  }, [])

  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.quantity, 0)
  const total = cartTotal + DELIVERY_FEE

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const endpoint = isLogin ? '/api/shop/auth/login' : '/api/shop/auth/register'
      const body = isLogin
        ? { phone: customerPhone, password }
        : { name: customerName, phone: customerPhone, address: customerAddress, password }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()

      if (!res.ok) {
        toast.error(data.error || 'Authentication failed')
        return
      }

      toast.success(isLogin ? 'Welcome back!' : 'Account created!')
      setIsLoggedIn(true)
      setDeliveryAddress(customerAddress)
      setStep('details')
    } catch {
      toast.error('Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  async function placeOrder() {
    if (!deliveryAddress.trim()) {
      toast.error('Please enter your delivery address')
      return
    }
    if (cart.length === 0) {
      toast.error('Cart is empty')
      return
    }

    setPlacingOrder(true)
    try {
      const res = await fetch('/api/shop/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart,
          deliveryAddress,
          paymentMethod,
          note,
        }),
      })
      const data = await res.json()

      if (!res.ok) {
        toast.error(data.error || 'Failed to place order')
        return
      }

      // Clear cart
      localStorage.removeItem(CART_KEY)
      setCart([])
      setOrderResult(data.data)
      setStep('confirm')
      toast.success('Order placed successfully!')
    } catch {
      toast.error('Failed to place order')
    } finally {
      setPlacingOrder(false)
    }
  }

  // Redirect if cart is empty (and not on confirmation step)
  if (cart.length === 0 && step !== 'confirm') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center">
        <Package className="h-12 w-12 text-muted-foreground mb-3" />
        <p className="text-muted-foreground mb-4">Your cart is empty</p>
        <Button onClick={() => router.push('/shop')}>Browse Products</Button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border/40 glass-strong">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => step === 'confirm' ? router.push('/shop') : router.push('/shop')}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-brand-gradient flex items-center justify-center">
              <Store className="h-4 w-4 text-white" />
            </div>
            <span className="font-bold text-sm">Grox Supermarket</span>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6">
        {/* Step indicator */}
        {step !== 'confirm' && (
          <div className="flex items-center gap-2 mb-6 text-xs">
            <div className={`flex items-center gap-1 ${step === 'auth' ? 'text-primary' : 'text-muted-foreground'}`}>
              <div className={`h-6 w-6 rounded-full flex items-center justify-center ${step === 'auth' ? 'bg-primary text-white' : 'bg-muted'}`}>1</div>
              Account
            </div>
            <div className="h-px w-8 bg-border" />
            <div className={`flex items-center gap-1 ${step === 'details' ? 'text-primary' : 'text-muted-foreground'}`}>
              <div className={`h-6 w-6 rounded-full flex items-center justify-center ${step === 'details' ? 'bg-primary text-white' : 'bg-muted'}`}>2</div>
              Delivery & Payment
            </div>
          </div>
        )}

        {/* Step 1: Auth */}
        {step === 'auth' && (
          <div className="max-w-md mx-auto">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">
                  {isLogin ? 'Login to Your Account' : 'Create Account to Continue'}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {isLogin ? 'Welcome back! Please login to place your order.' : 'Create an account to place your order and track delivery.'}
                </p>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAuth} className="space-y-3">
                  {!isLogin && (
                    <div>
                      <Label className="text-xs">Full Name</Label>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="John Doe" className="pl-9" required />
                      </div>
                    </div>
                  )}
                  <div>
                    <Label className="text-xs">Phone Number</Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="0803 123 4567" className="pl-9" required />
                    </div>
                  </div>
                  {!isLogin && (
                    <div>
                      <Label className="text-xs">Delivery Address</Label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="123 Allen Ave, Ilesha" className="pl-9" required />
                      </div>
                    </div>
                  )}
                  <div>
                    <Label className="text-xs">Password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="pl-9" required />
                    </div>
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : (isLogin ? 'Login' : 'Create Account & Continue')}
                  </Button>
                </form>
                <div className="text-center mt-3 text-xs text-muted-foreground">
                  {isLogin ? "Don't have an account? " : 'Already have an account? '}
                  <button onClick={() => setIsLogin(!isLogin)} className="text-primary hover:underline">
                    {isLogin ? 'Create one' : 'Login'}
                  </button>
                </div>
              </CardContent>
            </Card>

            {/* Order summary */}
            <OrderSummary cart={cart} total={total} />
          </div>
        )}

        {/* Step 2: Delivery + Payment */}
        {step === 'details' && (
          <div className="grid lg:grid-cols-[1fr_360px] gap-4">
            <div className="space-y-4">
              {/* Delivery details */}
              <Card>
                <CardHeader><CardTitle className="text-base">Delivery Details</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs">Name</Label>
                      <Input value={customerName} readOnly className="bg-muted/40" />
                    </div>
                    <div>
                      <Label className="text-xs">Phone</Label>
                      <Input value={customerPhone} readOnly className="bg-muted/40" />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Delivery Address</Label>
                    <Textarea
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Enter your full delivery address"
                      rows={2}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Note (optional)</Label>
                    <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Call before delivery" />
                  </div>
                </CardContent>
              </Card>

              {/* Payment method */}
              <Card>
                <CardHeader><CardTitle className="text-base">Payment Method</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <button
                    onClick={() => setPaymentMethod('BANK_TRANSFER')}
                    className={`w-full text-left rounded-lg border p-4 transition-all ${paymentMethod === 'BANK_TRANSFER' ? 'border-primary bg-primary/5' : 'border-border/40 hover:bg-accent/30'}`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-medium">🏦 Bank Transfer</div>
                        <div className="text-[10px] text-muted-foreground mt-1">
                          Transfer to GROX SHOPPING STORE<br />
                          5153278123 — MONIE POINT
                        </div>
                      </div>
                      <div className={`h-4 w-4 rounded-full border-2 ${paymentMethod === 'BANK_TRANSFER' ? 'border-primary bg-primary' : 'border-border'}`} />
                    </div>
                  </button>
                  <button
                    onClick={() => setPaymentMethod('COD')}
                    className={`w-full text-left rounded-lg border p-4 transition-all ${paymentMethod === 'COD' ? 'border-primary bg-primary/5' : 'border-border/40 hover:bg-accent/30'}`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-medium">💵 Cash on Delivery</div>
                        <div className="text-[10px] text-muted-foreground mt-1">Pay when you receive your order</div>
                      </div>
                      <div className={`h-4 w-4 rounded-full border-2 ${paymentMethod === 'COD' ? 'border-primary bg-primary' : 'border-border'}`} />
                    </div>
                  </button>
                </CardContent>
              </Card>
            </div>

            {/* Order summary */}
            <div>
              <OrderSummary cart={cart} total={total}>
                <Button className="w-full h-11" onClick={placeOrder} disabled={placingOrder}>
                  {placingOrder ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Place Order — {formatNGN(total)}</>}
                </Button>
              </OrderSummary>
            </div>
          </div>
        )}

        {/* Step 3: Confirmation */}
        {step === 'confirm' && orderResult && (
          <div className="max-w-md mx-auto text-center py-10">
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}>
              <div className="h-16 w-16 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="h-8 w-8 text-emerald-500" />
              </div>
            </motion.div>
            <h2 className="text-xl font-bold">Order Placed Successfully!</h2>
            <p className="text-sm text-muted-foreground mt-2 mb-4">
              Order Number: <span className="font-mono font-bold text-primary">{orderResult.orderNumber}</span>
            </p>
            <p className="text-sm text-muted-foreground mb-6">
              We've received your order. Our team will confirm your payment and prepare your items for delivery.
            </p>

            {orderResult.bankDetails && (
              <Card className="text-left mb-6">
                <CardHeader><CardTitle className="text-sm">Bank Transfer Details</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Amount</span><span className="font-bold">{formatNGN(orderResult.total)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Account Name</span><span>{orderResult.bankDetails.accountName}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Account Number</span><span className="font-mono font-bold">{orderResult.bankDetails.accountNumber}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Bank</span><span>{orderResult.bankDetails.bankName}</span></div>
                  <div className="text-[10px] text-muted-foreground pt-2 border-t">
                    After payment, send proof via WhatsApp or call us to confirm.
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => router.push(`/shop/track/${orderResult.orderNumber}`)}>
                Track My Order
              </Button>
              <Button className="flex-1" onClick={() => router.push('/shop')}>
                Continue Shopping
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

function OrderSummary({ cart, total, children }: { cart: CartItem[]; total: number; children?: React.ReactNode }) {
  const subtotal = cart.reduce((sum, c) => sum + c.price * c.quantity, 0)
  return (
    <Card className="mt-4">
      <CardHeader><CardTitle className="text-sm">Order Summary</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {cart.map(item => (
          <div key={item.productId} className="flex justify-between text-sm">
            <span className="truncate flex-1 pr-2">{item.productName} × {item.quantity}</span>
            <span className="font-medium">{formatNGN(item.price * item.quantity)}</span>
          </div>
        ))}
        <div className="border-t pt-2 space-y-1">
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Subtotal</span><span>{formatNGN(subtotal)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Delivery</span><span>{formatNGN(DELIVERY_FEE)}</span></div>
          <div className="flex justify-between font-bold"><span>Total</span><span className="text-primary">{formatNGN(total)}</span></div>
        </div>
        {children}
      </CardContent>
    </Card>
  )
}