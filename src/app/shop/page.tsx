'use client'

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  Search, ShoppingCart, X, Plus, Minus, Store, Package,
  Wine, Coffee, Cookie, Milk, ShoppingBag, Tag, ArrowRight,
  Loader2, CheckCircle2, AlertCircle,
} from 'lucide-react'
import { User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import { formatNGN } from '@/lib/constants'
import { useRouter } from 'next/navigation'

interface ShopProduct {
  id: string
  name: string
  sku: string
  price: number
  wholesalePrice: number
  wholesalePackSize: number
  image: string | null
  description: string | null
  categoryId: string | null
  categoryName: string | null
  currentStock: number
  stockStatus: string
  hasWholesale: boolean
}

interface CartItem {
  productId: string
  productName: string
  sku: string
  price: number
  quantity: number
}

function getProductIcon(name: string) {
  const n = name.toLowerCase()
  if (n.includes('malt') || n.includes('beer') || n.includes('wine') || n.includes('bitter') || n.includes('drink') || n.includes('spirit')) return Wine
  if (n.includes('milo') || n.includes('coffee') || n.includes('tea') || n.includes('cocoa')) return Coffee
  if (n.includes('milk') || n.includes('cream') || n.includes('yogurt')) return Milk
  if (n.includes('biscuit') || n.includes('cookie') || n.includes('snack') || n.includes('chocolate') || n.includes('candy')) return Cookie
  if (n.includes('soap') || n.includes('detergent') || n.includes('bleach')) return ShoppingBag
  return Tag
}

const CART_KEY = 'grox_shop_cart'

export default function ShopPage() {
  const router = useRouter()
  const [products, setProducts] = React.useState<ShopProduct[]>([])
  const [categories, setCategories] = React.useState<{ id: string; name: string }[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [activeCategory, setActiveCategory] = React.useState<string | null>(null)
  const [cart, setCart] = React.useState<CartItem[]>([])
  const [cartOpen, setCartOpen] = React.useState(false)

  // Load cart from localStorage
  React.useEffect(() => {
    const saved = localStorage.getItem(CART_KEY)
    if (saved) {
      try { setCart(JSON.parse(saved)) } catch { }
    }
  }, [])

  // Save cart to localStorage
  React.useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart))
  }, [cart])

  // Fetch ALL products once on mount — filter client-side
  React.useEffect(() => {
    setLoading(true)
    fetch('/api/shop/products')
      .then(r => r.json())
      .then(data => {
        setProducts(data.products || [])
        if (data.categories) setCategories(data.categories)
      })
      .catch(() => toast.error('Failed to load products'))
      .finally(() => setLoading(false))
  }, [])

  // Filter client-side by both search AND category
  const filtered = React.useMemo(() => {
    let result = products
    if (activeCategory) {
      result = result.filter(p => p.categoryId === activeCategory)
    }
    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      )
    }
    return result
  }, [products, activeCategory, search])

  function addToCart(p: ShopProduct) {
    if (p.stockStatus === 'OUT_OF_STOCK') {
      toast.error(`${p.name} is out of stock`)
      return
    }
    setCart(prev => {
      const existing = prev.find(c => c.productId === p.id)
      if (existing) {
        if (existing.quantity >= p.currentStock) {
          toast.error(`Only ${p.currentStock} available`)
          return prev
        }
        return prev.map(c => c.productId === p.id ? { ...c, quantity: c.quantity + 1 } : c)
      }
      return [...prev, { productId: p.id, productName: p.name, sku: p.sku, price: p.price, quantity: 1 }]
    })
    toast.success(`${p.name} added to cart`)
  }

  function updateQty(productId: string, delta: number) {
    setCart(prev => prev.map(c => {
      if (c.productId !== productId) return c
      const newQty = Math.max(1, c.quantity + delta)
      return { ...c, quantity: newQty }
    }))
  }

  function removeFromCart(productId: string) {
    setCart(prev => prev.filter(c => c.productId !== productId))
  }

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0)
  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.quantity, 0)
  const deliveryFee = cart.length > 0 ? 1000 : 0

  return (
    <div className="min-h-screen bg-background pb-14 md:pb-0">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border/40 glass-strong">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center gap-4">
          <button onClick={() => router.push('/')} className="flex items-center gap-2 shrink-0 hover:opacity-80 transition-opacity">
            <div className="h-9 w-9 rounded-lg bg-brand-gradient flex items-center justify-center">
              <Store className="h-4 w-4 text-white" />
            </div>
            <div className="hidden sm:block text-left">
              <div className="text-sm font-bold">Grox Supermarket</div>
              <div className="text-[10px] text-muted-foreground">Online Store</div>
            </div>
          </button>

          <div className="flex-1 relative max-w-2xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products..."
              className="pl-9 h-10"
            />
          </div>

          <Button variant="outline" size="sm" onClick={() => router.push('/shop/track')} className="hidden sm:flex">
            Track Order
          </Button>

          <Button variant="default" size="sm" onClick={() => setCartOpen(true)} className="relative">
            <ShoppingCart className="h-4 w-4" />
            <span className="hidden sm:inline ml-1">Cart</span>
            {cartCount > 0 && (
              <span className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </Button>
        </div>

        {/* Category chips */}
        <div className="border-t border-border/20">
          <div className="max-w-7xl mx-auto px-4 py-2 flex gap-2 overflow-x-auto">
            <button
              onClick={() => { setActiveCategory(null); setSearch('') }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${!activeCategory ? 'bg-primary text-primary-foreground' : 'bg-muted/40 text-muted-foreground hover:bg-muted'
                }`}
            >
              All Products
            </button>
            {categories.map(c => (
              <button
                key={c.id}
                onClick={() => { setActiveCategory(c.id); setSearch('') }}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${activeCategory === c.id ? 'bg-primary text-primary-foreground' : 'bg-muted/40 text-muted-foreground hover:bg-muted'
                  }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Product grid */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {[...Array(10)].map((_, i) => <Skeleton key={i} className="h-64 rounded-lg" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Package className="h-12 w-12 text-muted-foreground mb-3" />
            <p className="text-muted-foreground">No products found. Try a different search.</p>
          </div>
        ) : (
          <>
            <div className="text-sm text-muted-foreground mb-4">
              Showing {filtered.length} products
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
              {filtered.map(p => {
                const Icon = getProductIcon(p.name)
                return (
                  <motion.div
                    key={p.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-lg border border-border/40 bg-card overflow-hidden hover:border-primary/40 hover:shadow-md transition-all flex flex-col"
                  >
                    {/* Image */}
                    <div className="aspect-square bg-muted/30 flex items-center justify-center overflow-hidden">
                      {p.image ? (
                        <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                      ) : (
                        <Icon className="h-12 w-12 text-primary/30" />
                      )}
                    </div>

                    {/* Info */}
                    <div className="p-3 flex flex-col gap-2 flex-1">
                      <div className="text-sm font-medium line-clamp-2">{p.name}</div>

                      <div className="flex items-center justify-between">
                        <span className="text-base font-bold text-primary">{formatNGN(p.price)}</span>
                        {p.hasWholesale && (
                          <Badge variant="outline" className="text-[9px] bg-emerald-500/10 text-emerald-500 border-emerald-500/30">
                            Wholesale
                          </Badge>
                        )}
                      </div>

                      {/* Stock status */}
                      <div className="text-[10px]">
                        {p.stockStatus === 'IN_STOCK' && (
                          <span className="text-emerald-500 flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> In Stock ({p.currentStock})
                          </span>
                        )}
                        {p.stockStatus === 'LOW_STOCK' && (
                          <span className="text-amber-500 flex items-center gap-1">
                            <AlertCircle className="h-3 w-3" /> Low Stock ({p.currentStock})
                          </span>
                        )}
                        {p.stockStatus === 'OUT_OF_STOCK' && (
                          <span className="text-rose-500 flex items-center gap-1">
                            <X className="h-3 w-3" /> Out of Stock
                          </span>
                        )}
                      </div>

                      {/* Add to cart */}
                      <Button
                        size="sm"
                        className="w-full mt-auto"
                        disabled={p.stockStatus === 'OUT_OF_STOCK'}
                        onClick={() => addToCart(p)}
                      >
                        {p.stockStatus === 'OUT_OF_STOCK' ? 'Unavailable' : (
                          <><Plus className="h-3.5 w-3.5" /> Add to Cart</>
                        )}
                      </Button>
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </>
        )}
      </main>

      {/* Cart Drawer */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" /> Your Cart ({cartCount})
            </SheetTitle>
          </SheetHeader>

          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-center text-muted-foreground">
              <ShoppingCart className="h-12 w-12 mb-2 opacity-40" />
              <p className="text-sm">Your cart is empty</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setCartOpen(false)}>
                Continue Shopping
              </Button>
            </div>
          ) : (
            <div className="px-4 pb-6 space-y-3 mt-4">
              <AnimatePresence initial={false}>
                {cart.map((item, i) => (
                  <motion.div
                    key={item.productId}
                    layout
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 30 }}
                    className="rounded-lg border border-border/40 p-3 flex items-center gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium line-clamp-1">{item.productName}</div>
                      <div className="text-xs text-muted-foreground">{formatNGN(item.price)} each</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => updateQty(item.productId, -1)}>
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-8 text-center text-sm font-medium">{item.quantity}</span>
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => updateQty(item.productId, 1)}>
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold">{formatNGN(item.price * item.quantity)}</div>
                      <button onClick={() => removeFromCart(item.productId)} className="text-[10px] text-rose-500 hover:underline">
                        Remove
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {/* Totals */}
              <div className="border-t border-border/40 pt-3 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="font-medium">{formatNGN(cartTotal)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Delivery Fee</span>
                  <span className="font-medium">{formatNGN(deliveryFee)}</span>
                </div>
                <div className="flex justify-between text-base font-bold">
                  <span>Total</span>
                  <span className="text-primary">{formatNGN(cartTotal + deliveryFee)}</span>
                </div>
              </div>

              <Button
                className="w-full h-11"
                onClick={() => {
                  setCartOpen(false)
                  router.push('/shop/checkout')
                }}
              >
                Proceed to Checkout <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 glass-strong border-t border-border/40">
        <div className="flex items-center justify-around h-14 px-2">
          <button onClick={() => router.push('/')} className="flex flex-col items-center gap-0.5 text-muted-foreground">
            <Store className="h-5 w-5" /><span className="text-[9px]">Home</span>
          </button>
          <button className="flex flex-col items-center gap-0.5 text-primary">
            <ShoppingBag className="h-5 w-5" /><span className="text-[9px]">Shop</span>
          </button>
          <button onClick={() => router.push('/shop/checkout')} className="flex flex-col items-center gap-0.5 text-muted-foreground">
            <ShoppingCart className="h-5 w-5" /><span className="text-[9px]">Cart</span>
          </button>
          <button onClick={() => router.push('/shop/track')} className="flex flex-col items-center gap-0.5 text-muted-foreground">
            <Package className="h-5 w-5" /><span className="text-[9px]">Track</span>
          </button>
          <button onClick={() => router.push('/login')} className="flex flex-col items-center gap-0.5 text-muted-foreground">
            <User className="h-5 w-5" /><span className="text-[9px]">Account</span>
          </button>
        </div>
      </nav>
    </div>
  )
}