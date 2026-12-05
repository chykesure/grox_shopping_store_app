// Grox Shopping Store — Online Storefront (DEFINITIVE VERSION)
// Uses fetch() directly to avoid api.get wrapper confusion
// Reads exact field names from your /api/shop/products endpoint
'use client'

import * as React from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import {
  Store, Search, ShoppingBag, Package, ArrowRight, ArrowLeft,
  ChevronRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { formatNGN } from '@/lib/constants'
import { toast } from 'sonner'

// Match EVERY field your API might return — union of all known formats
interface ShopProduct {
  id: string
  name: string
  sku?: string
  barcode?: string | null
  categoryId?: string | null
  categoryName?: string | null
  // Price — your API uses "price", some versions use "sellingPrice"
  price?: number
  sellingPrice?: number
  wholesalePrice?: number
  wholesalePackSize?: number
  image?: string | null
  description?: string | null
  // Stock — your API uses "currentStock" + "stockStatus"
  currentStock?: number
  stockQuantity?: number
  stockStatus?: string
  inStock?: boolean
  hasWholesale?: boolean
}

interface Category {
  id: string
  name: string
}

interface CartItem {
  productId: string
  name: string
  price: number
  quantity: number
  image: string | null
}

const CART_KEY = 'grox-cart'

// Helper: extract product array from ANY response shape
function extractProducts(data: unknown): ShopProduct[] {
  if (Array.isArray(data)) return data
  if (!data || typeof data !== 'object') return []
  const obj = data as Record<string, unknown>

  // { products: [...] }
  if (Array.isArray(obj.products)) return obj.products as ShopProduct[]
  // { items: [...] }
  if (Array.isArray(obj.items)) return obj.items as ShopProduct[]
  // { data: { products: [...] } }
  if (obj.data && typeof obj.data === 'object') {
    const inner = obj.data as Record<string, unknown>
    if (Array.isArray(inner.products)) return inner.products as ShopProduct[]
    if (Array.isArray(inner.items)) return inner.items as ShopProduct[]
    if (Array.isArray(inner)) return inner as ShopProduct[]
  }
  return []
}

// Helper: extract categories from ANY response shape
function extractCategories(data: unknown): Category[] {
  if (Array.isArray(data)) return data as Category[]
  if (!data || typeof data !== 'object') return []
  const obj = data as Record<string, unknown>

  if (Array.isArray(obj.categories)) return obj.categories as Category[]
  if (Array.isArray(obj.data)) return obj.data as Category[]
  if (obj.data && typeof obj.data === 'object') {
    const inner = obj.data as Record<string, unknown>
    if (Array.isArray(inner.categories)) return inner.categories as Category[]
    if (Array.isArray(inner)) return inner as Category[]
  }
  return []
}

// Helper: get price regardless of field name
function getPrice(p: ShopProduct): number {
  return p.price ?? p.sellingPrice ?? 0
}

// Helper: get stock regardless of field name
function getStockQty(p: ShopProduct): number {
  return p.currentStock ?? p.stockQuantity ?? 0
}

// Helper: check if in stock regardless of field name
function checkInStock(p: ShopProduct): boolean {
  if (typeof p.inStock === 'boolean') return p.inStock
  if (p.stockStatus) return p.stockStatus === 'IN_STOCK' || p.stockStatus === 'in_stock'
  return getStockQty(p) > 0
}

export default function ShopPage() {
  const [categories, setCategories] = React.useState<Category[]>([])
  const [activeCategory, setActiveCategory] = React.useState<string | null>(null)
  const [search, setSearch] = React.useState('')
  const [searchInput, setSearchInput] = React.useState('')
  const [products, setProducts] = React.useState<ShopProduct[]>([])
  const [loading, setLoading] = React.useState(true)
  const [cart, setCart] = React.useState<CartItem[]>([])
  const [cartOpen, setCartOpen] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [total, setTotal] = React.useState(0)

  // Load cart from localStorage
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(CART_KEY)
      if (saved) setCart(JSON.parse(saved))
    } catch { }
  }, [])

  // Save cart to localStorage
  React.useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart))
  }, [cart])

  // Fetch categories using fetch() directly
  React.useEffect(() => {
    fetch('/api/shop/categories')
      .then((r) => r.json())
      .then((data) => {
        const cats = extractCategories(data)
        if (cats.length > 0) {
          setCategories(cats)
        } else {
          // Fallback: extract from products
          return fetch('/api/shop/products?limit=200')
            .then((r) => r.json())
            .then((pdata) => {
              const prods = extractProducts(pdata)
              const catMap = new Map<string, string>()
              for (const p of prods) {
                if (p.categoryId && p.categoryName) {
                  catMap.set(p.categoryId, p.categoryName)
                }
              }
              setCategories(
                Array.from(catMap.entries()).map(([id, name]) => ({ id, name }))
              )
            })
        }
      })
      .catch(() => { })
  }, [])

  // Debounce search
  React.useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  // Fetch products using fetch() directly — no api.get wrapper confusion
  React.useEffect(() => {
    // AbortController: while the shopper types, several requests end up in
    // flight. Without an abort, a SLOWER older response can land after a
    // newer one and overwrite it — on a slow server that looked like "search
    // shows the wrong/stale products and takes forever". Aborting the previous
    // request on every new keystroke guarantees only the latest search wins.
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    const params = new URLSearchParams()
    if (activeCategory) params.set('categoryId', activeCategory)
    if (search) params.set('search', search)
    params.set('limit', '100')
    const url = `/api/shop/products${params.toString() ? '?' + params.toString() : ''}`

    fetch(url, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`API returned ${r.status}`)
        return r.json()
      })
      .then((data) => {
        setProducts(extractProducts(data))
        // Read total from the response — handles all API response shapes
        const d = data as Record<string, unknown>
        if (typeof d.total === 'number') setTotal(d.total)
        else if (d.data && typeof d.data === 'object' && typeof (d.data as Record<string, unknown>).total === 'number') {
          setTotal((d.data as Record<string, unknown>).total as number)
        }
        else setTotal(extractProducts(data).length)
        setLoading(false)
      })
      .catch((err: unknown) => {
        // Aborted requests are expected while typing — not errors.
        if ((err as Error)?.name === 'AbortError') return
        setError('Could not load products. Please check your connection and try again.')
        setLoading(false)
      })

    return () => controller.abort()
  }, [activeCategory, search])

  const cartCount = cart.reduce((a, c) => a + c.quantity, 0)
  const cartTotal = cart.reduce((a, c) => a + c.price * c.quantity, 0)

  function addToCart(p: ShopProduct) {
    const price = getPrice(p)
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === p.id)
      if (existing) {
        return prev.map((c) =>
          c.productId === p.id ? { ...c, quantity: c.quantity + 1 } : c
        )
      }
      return [...prev, {
        productId: p.id,
        name: p.name,
        price,
        quantity: 1,
        image: p.image ?? null,
      }]
    })
    toast.success(`${p.name} added to cart`, {
      description: `₦${price.toLocaleString()} · Quantity: 1`,
      duration: 2000,
    })
  }

  function updateQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((c) => c.productId === productId ? { ...c, quantity: c.quantity + delta } : c)
        .filter((c) => c.quantity > 0)
    )
  }

  function removeFromCart(productId: string) {
    setCart((prev) => prev.filter((c) => c.productId !== productId))
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
        <div className="container mx-auto px-4">
          <div className="flex items-center gap-4 h-16">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <div className="h-9 w-9 rounded-lg bg-brand-gradient flex items-center justify-center">
                <Store className="h-5 w-5 text-white" />
              </div>
              <div className="hidden sm:block">
                <div className="text-sm font-bold leading-tight">Grox Supermarket</div>
                <div className="text-[10px] text-muted-foreground leading-tight">Online Store</div>
              </div>
            </Link>

            <div className="flex-1 max-w-2xl relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search products..."
                className="pl-10 h-10"
              />
            </div>

            <Link href="/shop/track" className="hidden sm:block">
              <Button variant="ghost" size="sm">Track Order</Button>
            </Link>

            <Button
              onClick={() => setCartOpen(true)}
              className="bg-brand-gradient text-white border-0 relative"
              size="sm"
            >
              <ShoppingBag className="h-4 w-4 mr-1.5" />
              Cart
              {cartCount > 0 && (
                <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {cartCount}
                </span>
              )}
            </Button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto py-2 -mx-1 px-1 scrollbar-hide">
            <button
              onClick={() => setActiveCategory(null)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${!activeCategory ? 'bg-brand-gradient text-white' : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                }`}
            >
              All Products
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${activeCategory === cat.id ? 'bg-brand-gradient text-white' : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                  }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm text-muted-foreground">
            {loading ? 'Loading...' : `${total} product${total !== 1 ? 's' : ''} found`}
            {activeCategory && (
              <span className="ml-1">
                in {categories.find((c) => c.id === activeCategory)?.name || 'category'}
              </span>
            )}
          </p>
          {error && (
            <p className="text-xs text-rose-500">Error: {error}</p>
          )}
        </div>

        {/* Full skeleton ONLY while there is nothing to show yet. During a new
            search the current grid stays on screen — re-mounting every product
            card per keystroke made the shop feel slower than it is. */}
        {loading && products.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {[...Array(12)].map((_, i) => (
              <div key={i} className="aspect-square rounded-lg bg-muted/40 animate-pulse" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Package className="h-12 w-12 text-muted-foreground/40 mb-3" />
            <p className="text-sm text-muted-foreground">No products found.</p>
            <p className="text-xs text-muted-foreground/70 mt-1">
              Try a different search or category.
            </p>
            {(activeCategory || search) && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setActiveCategory(null)
                  setSearchInput('')
                  setSearch('')
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {products.map((p, i) => {
              const price = getPrice(p)
              const stockQty = getStockQty(p)
              const inStock = checkInStock(p)
              return (
                <motion.div
                  key={p.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.02, 0.3) }}
                >
                  <Card className="overflow-hidden hover:border-primary/40 transition-all group cursor-pointer" onClick={() => inStock && addToCart(p)}>
                    {/* Product image — object-contain so uploaded photos are never cropped or stretched */}
                    <div className="aspect-square bg-background relative overflow-hidden">
                      {p.image ? (
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-full h-full object-contain p-2 transition-transform duration-300 group-hover:scale-110"
                          loading="lazy"
                          onError={(e) => {
                            // If image fails to load, show letter avatar fallback
                            const img = e.currentTarget
                            img.style.display = 'none'
                            const parent = img.parentElement
                            if (parent && !parent.querySelector('.fallback-avatar')) {
                              const div = document.createElement('div')
                              div.className = 'fallback-avatar w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-500/15 to-violet-500/15'
                              div.innerHTML = `<span class="text-3xl font-bold text-primary/60">${p.name.charAt(0).toUpperCase()}</span>`
                              parent.appendChild(div)
                            }
                          }}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-muted/30 to-muted/10">
                          <span className="text-3xl font-bold text-muted-foreground/30">
                            {p.name?.charAt(0).toUpperCase() || '?'}
                          </span>
                        </div>
                      )}
                      {/* Out of stock overlay */}
                      {!inStock && (
                        <div className="absolute inset-0 bg-background/70 flex items-center justify-center backdrop-blur-sm">
                          <Badge variant="secondary" className="text-xs">Out of stock</Badge>
                        </div>
                      )}
                      {/* Quick add button on hover (desktop) */}
                      {inStock && (
                        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button
                            size="sm"
                            className="w-full bg-brand-gradient text-white border-0 h-7 text-xs"
                            onClick={(e) => { e.stopPropagation(); addToCart(p) }}
                          >
                            <ShoppingBag className="h-3 w-3 mr-1" /> Quick Add
                          </Button>
                        </div>
                      )}
                    </div>
                    <CardContent className="p-3">
                      <div className="text-xs font-medium line-clamp-2 h-8 leading-4">{p.name}</div>
                      <div className="mt-1.5 flex items-center justify-between">
                        <div className="text-sm font-bold text-primary">{formatNGN(getPrice(p))}</div>
                        {inStock && (
                          <Badge variant="outline" className="text-[9px] bg-emerald-500/10 text-emerald-600">
                            {getStockQty(p) > 0 ? `${getStockQty(p)} in stock` : 'In stock'}
                          </Badge>
                        )}
                      </div>
                      <Button
                        size="sm"
                        className="w-full mt-2 h-7 text-xs"
                        disabled={!inStock}
                        onClick={(e) => { e.stopPropagation(); addToCart(p) }}
                      >
                        <ShoppingBag className="h-3 w-3 mr-1" /> Add to Cart
                      </Button>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </div>
        )}
      </main>

      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/50" onClick={() => setCartOpen(false)} />
          <div className="relative w-full max-w-md bg-background h-full overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-background border-b p-4 flex items-center justify-between">
              <h2 className="font-bold flex items-center gap-2">
                <ShoppingBag className="h-5 w-5" /> Your Cart ({cartCount})
              </h2>
              <Button variant="ghost" size="sm" onClick={() => setCartOpen(false)}>Close</Button>
            </div>
            <div className="p-4 space-y-3">
              {cart.length === 0 ? (
                <div className="text-center py-12">
                  <ShoppingBag className="h-12 w-12 mx-auto text-muted-foreground/40 mb-3" />
                  <p className="text-sm text-muted-foreground">Your cart is empty</p>
                </div>
              ) : (
                <>
                  {cart.map((item) => (
                    <div key={item.productId} className="flex items-center gap-3 rounded-lg border p-2">
                      <div className="h-12 w-12 rounded bg-background border border-border/40 overflow-hidden shrink-0">
                        {item.image ? (
                          <img src={item.image} alt={item.name} className="w-full h-full object-contain" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Package className="h-5 w-5 text-muted-foreground/40" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium line-clamp-1">{item.name}</div>
                        <div className="text-xs text-muted-foreground">{formatNGN(item.price)} each</div>
                        <div className="flex items-center gap-2 mt-1">
                          <Button size="sm" variant="outline" className="h-6 w-6 p-0" onClick={() => updateQty(item.productId, -1)}>−</Button>
                          <span className="text-sm font-medium w-6 text-center">{item.quantity}</span>
                          <Button size="sm" variant="outline" className="h-6 w-6 p-0" onClick={() => updateQty(item.productId, 1)}>+</Button>
                          <Button size="sm" variant="ghost" className="h-6 text-xs ml-auto text-rose-500" onClick={() => removeFromCart(item.productId)}>Remove</Button>
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="border-t pt-3 mt-4">
                    <div className="flex justify-between text-lg font-bold">
                      <span>Total</span>
                      <span className="text-primary">{formatNGN(cartTotal)}</span>
                    </div>
                    <Link href="/shop/checkout" onClick={() => setCartOpen(false)}>
                      <Button className="w-full mt-3 bg-brand-gradient text-white border-0">
                        Checkout <ChevronRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}