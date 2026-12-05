// Grox Supermarket — POS View (fullscreen + keyboard shortcuts + receipt preview)
'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import {
  Pause, ListOrdered,
  ScanLine, Search, ShoppingCart, Trash2, Plus, Minus, X, User,
  Loader2, Receipt as ReceiptIcon, CreditCard, Smartphone, Banknote,
  ArrowLeftRight, Landmark, ArrowRight, Package2, AlertCircle, CheckCircle2,
  Printer, ShoppingBag, Tag, Wine, Coffee, Cookie, Milk,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { api } from '@/lib/fetcher'
import { useAppStore } from '@/lib/store'
import { useAuth } from '@/components/auth-provider'
import { formatNGN, PERMISSIONS, hasPermission, DEFAULT_STORE, formatDateTime } from '@/lib/constants'
import type { CartItem, PaymentMode } from '@/lib/types'

interface ProductRow {
  id: string
  name: string
  sku: string
  barcode: string | null
  costPrice?: number
  sellingPrice: number
  wholesalePrice: number
  stockWholesalePrice?: number | null
  wholesalePackSize: number
  currentStock: number
  image: string | null
  isActive: boolean
}

// PERF: the product grid renders at most this many cards. The catalogue can be
// 1,700+ products; mounting thousands of framer-motion buttons at once froze
// the POS UI for seconds on every search. 60 cards fill even large screens —
// a footer shows the remaining count and nudges the cashier to refine.
const MAX_GRID_RESULTS = 60

/** Wholesale price actually used by the sale API = the Stock row's price (falls back to product) */
function effectiveWholesalePrice(p: ProductRow): number {
  return typeof p.stockWholesalePrice === 'number' ? p.stockWholesalePrice : p.wholesalePrice
}

interface Customer {
  id: string
  name: string
  phone: string
  currentBalance: number
}

const PAYMENT_MODES: { value: PaymentMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'CASH', label: 'Cash', icon: Banknote },
  { value: 'MOBILE_MONEY', label: 'Mobile Money', icon: Smartphone },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer', icon: Landmark },
  { value: 'POS', label: 'POS', icon: CreditCard },
  { value: 'CARD', label: 'Card', icon: CreditCard },
  { value: 'CREDIT', label: 'Credit', icon: ArrowLeftRight },
]

// Product icon based on name keywords
function getProductIcon(name: string) {
  const n = name.toLowerCase()
  if (n.includes('malt') || n.includes('beer') || n.includes('wine') || n.includes('bitter') || n.includes('drink') || n.includes('spirit')) return Wine
  if (n.includes('milo') || n.includes('coffee') || n.includes('tea') || n.includes('cocoa')) return Coffee
  if (n.includes('milk') || n.includes('cream') || n.includes('yogurt')) return Milk
  if (n.includes('biscuit') || n.includes('cookie') || n.includes('snack') || n.includes('chocolate') || n.includes('candy')) return Cookie
  if (n.includes('soap') || n.includes('detergent') || n.includes('bleach')) return ShoppingBag
  return Tag
}

// ---- Parked (suspended) carts survive reloads and restarts -----------------
// They used to live in React state only: park a cart, reload the POS (or
// navigate away and back) and the parked items were gone. localStorage keeps
// each terminal's parked carts until the cashier resumes or discards them.
const PARK_KEY = 'grox-parked-carts-v1'

type ParkedCart = {
  id: string
  items: CartItem[]
  customer: { id: string; name: string } | null
  paymentMode: string
  total: number
  parkedAt: number
}

function loadParkedCarts(): ParkedCart[] {
  try {
    const raw = localStorage.getItem(PARK_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (c) =>
        c &&
        typeof c.id === 'string' &&
        typeof c.total === 'number' &&
        Array.isArray(c.items) &&
        c.items.every((it: CartItem) => it && typeof it.productId === 'string' && typeof it.quantity === 'number'),
    ) as ParkedCart[]
  } catch {
    return []
  }
}

function saveParkedCarts(carts: ParkedCart[]) {
  try {
    localStorage.setItem(PARK_KEY, JSON.stringify(carts))
  } catch {
    // Storage unavailable or full — parked carts still work for this session
  }
}

export function POSView() {
  const { user, logout, permissions } = useAuth()
  const router = useRouter()
  const {
    cart, addToCart, updateCartQty, removeFromCart, clearCart,
    cartCustomer, setCartCustomer, cartPaymentMode, setCartPaymentMode,
    setActiveView,
  } = useAppStore()

  const barcodeRef = React.useRef<HTMLInputElement>(null)
  const searchRef = React.useRef<HTMLInputElement>(null)
  const [barcode, setBarcode] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [products, setProducts] = React.useState<ProductRow[]>([])
  const [customers, setCustomers] = React.useState<Customer[]>([])
  const [loadingProducts, setLoadingProducts] = React.useState(true)
  const [checkingOut, setCheckingOut] = React.useState(false)
  const [lastInvoice, setLastInvoice] = React.useState<string | null>(null)
  const [pickProductOpen, setPickProductOpen] = React.useState(false)
  const [pickProducts, setPickProducts] = React.useState<ProductRow[]>([])
  const [wholesaleProduct, setWholesaleProduct] = React.useState<ProductRow | null>(null)
  const [wholesalePackCount, setWholesalePackCount] = React.useState(1)
  const [wholesaleMode, setWholesaleMode] = React.useState<'RETAIL' | 'WHOLESALE'>('RETAIL')
  const [showClearDialog, setShowClearDialog] = React.useState(false)
  const [suspendedCarts, setSuspendedCarts] = React.useState<ParkedCart[]>(loadParkedCarts)
  // Persist parked carts on every change — this is what keeps them alive
  // across reloads, navigation and app restarts.
  React.useEffect(() => { saveParkedCarts(suspendedCarts) }, [suspendedCarts])
  const [showSuspendedCarts, setShowSuspendedCarts] = React.useState(false)
  const [showReceiptPreview, setShowReceiptPreview] = React.useState(false)
  const [productCache, setProductCache] = React.useState<ProductRow[]>([])
  const [discountSettings, setDiscountSettings] = React.useState<{ enabled: boolean; rate: number }>({ enabled: false, rate: 0 })
  // Scan mode: Retail (default) or Wholesale. Scans NEVER open the retail/
  // wholesale popup — this toggle (F3) decides what a scan adds. Keeps the
  // scanner instant during busy queues; product-grid clicks still get the dialog.
  const [scanWholesale, setScanWholesale] = React.useState(false)
  // Keyboard-wedge scanner buffer + duplicate-scan guard
  const scanBufRef = React.useRef<{ text: string; firstAt: number; lastAt: number }>({ text: '', firstAt: 0, lastAt: 0 })
  const lastScanRef = React.useRef<{ code: string; at: number }>({ code: '', at: 0 })
  // Refs so global hotkeys/scanner always call the freshest closures
  const checkoutRef = React.useRef<() => void>(() => { })
  const addByCodeRef = React.useRef<(code: string, viaScanner?: boolean) => void>(() => { })
  // Add this state at the top of POSView:
  const [checkoutInProgress, setCheckoutInProgress] = React.useState(false)

  // Discount settings come from the admin Settings module. Refresh on mount,
  // on window focus and every 60s so changes made by an admin propagate to
  // open POS terminals without a full page reload.
  React.useEffect(() => {
    const load = () => {
      api.get<{ enabled: boolean; rate: number }>('/api/settings/discount')
        .then(setDiscountSettings)
        .catch(() => { })
    }
    load()
    const interval = setInterval(load, 60_000)
    window.addEventListener('focus', load)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', load)
    }
  }, [])

  // Exit button — logout cashier (they can't access dashboard), or send admin/manager back
  const handleExit = async () => {
    if (user?.role === 'CASHIER') {
      // Cashier can't access dashboard — log them out
      try {
        await fetch('/api/auth/logout', { method: 'POST' })
      } catch (e) {
        console.error('Logout API error:', e)
      }
      await logout()
      router.push('/login')
    } else {
      // Admin/Manager — go back to dashboard
      setActiveView('dashboard')
    }
  }


  function suspendCart() {
    if (cart.length === 0) return
    const parked = {
      id: `PARKED-${Date.now().toString(36).toUpperCase()}`,
      items: [...cart],
      customer: cartCustomer,
      paymentMode: cartPaymentMode,
      total: cart.reduce((acc, c) => acc + c.subtotal, 0),
      parkedAt: Date.now(),
    }
    setSuspendedCarts(prev => [...prev, parked])
    clearCart()
    toast.success(`Cart parked (${parked.items.length} items, ${formatNGN(parked.total)})`)
  }

  function resumeCart(id: string) {
    const parked = suspendedCarts.find(c => c.id === id)
    if (!parked) return
    if (cart.length > 0) { toast.error('Clear current cart first'); return }
    parked.items.forEach(item => addToCart(item))
    setCartCustomer(parked.customer)
    setCartPaymentMode(parked.paymentMode as typeof cartPaymentMode)
    setSuspendedCarts(prev => prev.filter(c => c.id !== id))
    setShowSuspendedCarts(false)
    toast.success(`Resumed cart`)
  }

  function deleteParkedCart(id: string) {
    setSuspendedCarts(prev => prev.filter(c => c.id !== id))
    toast.success('Parked cart discarded')
  }

  const canScan = hasPermission(user?.role || 'CASHIER', PERMISSIONS.POS_SCAN, permissions)
  const canCheckout = hasPermission(user?.role || 'CASHIER', PERMISSIONS.POS_CHECKOUT, permissions)

  // Search the catalogue for the grid. Debounced 250ms, plus a request-sequence
  // guard: with a slow link the response of an older keystroke can arrive after
  // a newer one — without the guard the grid would flicker back to stale
  // results, which read as "search is broken/slow".
  const searchReqRef = React.useRef(0)
  React.useEffect(() => {
    setLoadingProducts(true)
    const seq = ++searchReqRef.current
    const handle = setTimeout(() => {
      api.get<ProductRow[]>('/api/products', { query: { search } })
        .then((p) => { if (seq === searchReqRef.current) setProducts(p) })
        .finally(() => { if (seq === searchReqRef.current) setLoadingProducts(false) })
    }, 250)
    return () => clearTimeout(handle)
  }, [search])

  React.useEffect(() => {
    api.get<Customer[]>('/api/customers').then(setCustomers).catch(() => { })
  }, [])

  // Preload ALL products for instant barcode lookup (no network call per scan).
  // PERF: uses the dedicated /api/products/scan-cache endpoint (only the fields
  // a scan needs — about half the old payload) and refreshes every 60s ONLY
  // while the window is visible. The old code re-downloaded the full catalogue
  // on every focus + every minute even in the background, competing with
  // searches and checkouts for the database connection pool.
  React.useEffect(() => {
    const refresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      api.get<ProductRow[]>('/api/products/scan-cache').then(res => {
        setProductCache(Array.isArray(res) ? res : [])
      }).catch(() => { })
    }
    refresh()
    const interval = setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', refresh)
    }
  }, [])


  React.useEffect(() => {
    const interval = setInterval(() => {
      const active = document.activeElement as HTMLElement | null
      const isInputting = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable || active.closest('[role="dialog"]') || active.closest('[data-slot="dialog-content"]') || active.closest('[data-slot="select-content"]'))
      const dialogOpen = document.querySelector('[data-slot="dialog-content"]') || document.querySelector('[data-slot="alert-dialog-content"]')
      if (!isInputting && !dialogOpen && barcodeRef.current) {
        barcodeRef.current.focus()
      }
    }, 300) // 300ms — faster recovery, less waiting between scans
    return () => clearInterval(interval)
  }, [])

  // Global barcode-wedge capture. A hardware scanner "types" the code very fast
  // (<80ms between keystrokes) and ends with Enter. We detect that burst on the
  // window so a scan is captured INSTANTLY even when the scan input lost focus —
  // the cashier no longer waits for the auto-refocus between customers. Keys
  // typed into other inputs (search box, dialogs) are never hijacked, and slow
  // human typing never matches the scanner burst pattern.
  React.useEffect(() => {
    function handleScannerKey(e: KeyboardEvent) {
      const active = document.activeElement as HTMLElement | null
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable)) return
      if (document.querySelector('[data-slot="dialog-content"]') || document.querySelector('[data-slot="alert-dialog-content"]')) return
      const buf = scanBufRef.current
      const now = performance.now()
      if (e.key === 'Enter') {
        const isScan = buf.text.length >= 4 && buf.firstAt > 0 && (now - buf.firstAt) <= 1500 && (now - buf.lastAt) <= 250
        if (isScan) {
          e.preventDefault()
          const code = buf.text
          buf.text = ''; buf.firstAt = 0; buf.lastAt = 0
          addByCodeRef.current(code, true)
        }
        return
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const gap = now - buf.lastAt
        if (buf.text && gap > 150) buf.text = '' // too slow for a scanner — reset (human typing)
        if (!buf.text) buf.firstAt = now
        buf.text += e.key
        buf.lastAt = now
      }
    }
    window.addEventListener('keydown', handleScannerKey)
    return () => window.removeEventListener('keydown', handleScannerKey)
  }, [])

  React.useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const active = document.activeElement as HTMLElement | null
      const isTyping = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      const dialogOpen = document.querySelector('[data-slot="dialog-content"]') || document.querySelector('[data-slot="alert-dialog-content"]')

      if (e.key === 'F1') { e.preventDefault(); barcodeRef.current?.focus(); return }
      if (e.key === 'F2') { e.preventDefault(); searchRef.current?.focus(); return }
      if (e.key === 'F3') { e.preventDefault(); setScanWholesale(v => !v); return }
      // F4 = ONE-PRESS checkout: completes the sale and auto-prints.
      // The receipt preview is still available via the "Preview" button.
      if (e.key === 'F4') { e.preventDefault(); if (cart.length > 0 && canCheckout && !dialogOpen && !checkingOut) checkoutRef.current(); return }
      if (e.key === 'F9') { e.preventDefault(); if (cart.length > 0 && !dialogOpen) suspendCart(); return }
      if (e.key === 'Escape' && !isTyping && !dialogOpen && cart.length > 0) { e.preventDefault(); setShowClearDialog(true) }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [cart.length, canCheckout, checkingOut])

  // Core lookup+add used by BOTH the scan input (Enter) and the global scanner
  // capture. EXACT barcode/SKU match is tried first so a hardware scan resolves
  // instantly and unambiguously; fuzzy partial matches only kick in after that
  // (mainly for manual typing).
  function addByCode(query: string, viaScanner = false) {
    const q = query.trim().toLowerCase()
    if (!q) return

    // Duplicate-scan guard — many scanners resend the same code; a repeat
    // within 900ms is ignored so items are never added twice.
    const now = Date.now()
    if (viaScanner && lastScanRef.current.code === q && now - lastScanRef.current.at < 900) return
    if (viaScanner) lastScanRef.current = { code: q, at: now }

    // 1) Exact match on barcode/SKU — the fast scanner path (local cache, no network)
    const exact = productCache.find(p => p.barcode?.toLowerCase() === q || p.sku?.toLowerCase() === q)
    if (exact) {
      resolveProductAdd(exact, viaScanner)
      if (!viaScanner) setTimeout(() => barcodeRef.current?.focus(), 50)
      return
    }

    // 2) Partial matches (manual typing or partial barcode). Case-insensitive
    //    and token-based: every word typed must appear in the name, SKU or
    //    barcode, so "peak milk" finds "Peak Milk 350ml" in any letter case.
    const tokens = q.split(/\s+/).filter(Boolean)
    const results = productCache.filter(p => {
      const hay = `${p.name ?? ''} ${p.sku ?? ''} ${p.barcode ?? ''}`.toLowerCase()
      return tokens.every(t => hay.includes(t))
    })
    if (results.length === 1) {
      resolveProductAdd(results[0], viaScanner)
      if (!viaScanner) setTimeout(() => barcodeRef.current?.focus(), 50)
      return
    }
    if (results.length > 1) {
      setPickProducts(results)
      setPickProductOpen(true)
      return
    }

    // 3) Not in cache — exact-code lookup on the server (indexed, one row,
    //    one round trip). Covers codes scanned before the cache refreshed:
    //    newly stocked items resolve immediately instead of running the old
    //    full-catalogue search fallback (seconds over a remote DB).
    api.get<ProductRow | null>('/api/products/lookup', { query: { code: query }, silentError: true })
      .then((found) => {
        if (found) {
          // Cache missed it — refresh the cache in the background so the next
          // scan of the same item resolves locally again.
          api.get<ProductRow[]>('/api/products/scan-cache', { silentError: true })
            .then((res) => { if (Array.isArray(res)) setProductCache(res) })
            .catch(() => { })
          resolveProductAdd(found, viaScanner)
          if (!viaScanner) setTimeout(() => barcodeRef.current?.focus(), 50)
          return
        }
        // 4) Not an exact code anywhere. If the cache is empty (very first
        //    moments after opening the POS) fall back to the fuzzy search API;
        //    otherwise it is genuinely not found.
        if (productCache.length === 0) {
          api.get<ProductRow[]>('/api/products', { query: { search: query }, silentError: true })
            .then(res => {
              const data = Array.isArray(res) ? res : []
              if (data.length === 1) resolveProductAdd(data[0], viaScanner)
              else if (data.length > 1) { setPickProducts(data); setPickProductOpen(true) }
              else toast.error(`No product found for "${query}"`)
            }).catch(() => { })
          return
        }
        toast.error(`No product found for "${query}"`)
        setTimeout(() => barcodeRef.current?.focus(), 50)
      })
      .catch(() => {
        toast.error(`Lookup failed — try again`)
        setTimeout(() => barcodeRef.current?.focus(), 50)
      })
  }
  // Keep the global scanner capture pointed at the freshest lookup closure
  React.useEffect(() => { addByCodeRef.current = addByCode })

  function handleBarcodeEnter(e: React.FormEvent) {
    e.preventDefault()
    const query = barcode.trim()
    if (!query) return
    setBarcode('')
    addByCode(query, false)
  }

  async function resolveProductAdd(p: ProductRow, viaScanner = false) {
    if ((p.currentStock ?? 0) <= 0) {
      toast.error(`${p.name} is out of stock`, { description: 'Cannot add to cart' })
      setTimeout(() => barcodeRef.current?.focus(), 50)
      return
    }
    const hasWholesale = p.wholesalePackSize > 1 && effectiveWholesalePrice(p) > 0 && effectiveWholesalePrice(p) < p.sellingPrice

    // Scanner path: ZERO popups — the item is added instantly using the W/S
    // toggle (F3). This is what keeps the queue moving at the counter.
    if (viaScanner) {
      if (scanWholesale && hasWholesale) addToWholesaleCart(p, 1)
      else addToRetailCart(p)
      return
    }

    if (hasWholesale) {
      setWholesaleProduct(p)
      setWholesalePackCount(1)
      setWholesaleMode('RETAIL')
      return
    }
    addToRetailCart(p)
    toast.success(`${p.name} added to cart`, { description: `${formatNGN(p.sellingPrice)} × 1` })
  }

  function addToRetailCart(p: ProductRow) {
    addToCart({
      productId: p.id, productName: p.name, sku: p.sku, barcode: p.barcode || undefined,
      quantity: 1, price: p.sellingPrice, subtotal: p.sellingPrice, type: 'RETAIL',
      stockAvailable: p.currentStock ?? 0,
    })
  }

  function addToWholesaleCart(p: ProductRow, packCount: number) {
    const wPrice = effectiveWholesalePrice(p)
    const totalQty = packCount * p.wholesalePackSize
    const perPiecePrice = wPrice
    const subtotal = totalQty * perPiecePrice  // FIXED: multiply by total quantity
    addToCart({
      productId: p.id, productName: p.name, sku: p.sku, barcode: p.barcode || undefined,
      quantity: totalQty,
      price: perPiecePrice,  // per-piece price
      subtotal: subtotal,   // packCount × packSize × perPiecePrice
      type: 'WHOLESALE', packCount,
      sellingPricePerPiece: perPiecePrice,
      stockAvailable: p.currentStock ?? 0,
    })
    toast.success(`${p.name} added (wholesale)`, {
      description: `${packCount} packs × ${p.wholesalePackSize} pcs × ${formatNGN(perPiecePrice)} = ${formatNGN(subtotal)}`,
    })
  }

  function commitWholesale() {
    if (!wholesaleProduct) return
    const packCount = Math.max(1, Math.floor(wholesalePackCount))
    if (wholesaleMode === 'RETAIL') { addToRetailCart(wholesaleProduct) }
    else { addToWholesaleCart(wholesaleProduct, packCount) }
    setWholesaleProduct(null)
  }

  // Checkout button = ONE press: complete the sale, then auto-print on the
  // receipt view. No preview dialog in between (queue-friendly).
  function handleCheckoutClick() {
    if (cart.length === 0) { toast.error('Cart is empty'); return }
    if (cartPaymentMode === 'CREDIT' && !cartCustomer) { toast.error('Customer required for credit'); return }
    confirmCheckout()
  }

  async function confirmCheckout() {
    if (!user) { toast.error('Session expired'); return }
    if (checkoutInProgress) return  // ← Prevent double-submit
    if (cart.length === 0) { toast.error('Cart is empty'); return }

    setCheckoutInProgress(true)  // ← Lock immediately
    setCheckingOut(true)

    try {
      const items = cart.map((c) => ({
        productId: c.productId,
        quantity: c.quantity,
        price: c.price,
        type: c.type,
        packCount: c.packCount,
        sellingPricePerPiece: c.sellingPricePerPiece
      }))

      const result = await api.post<{ invoiceNumber: string }>('/api/sales', {
        items,
        paymentMode: cartPaymentMode,
        customerId: cartCustomer?.id || undefined,
        cashierId: user.id,
        cashierName: user.username,
        discount: discountAmount
      })

      toast.success(`Sale completed: ${result.invoiceNumber}`)
      setLastInvoice(result.invoiceNumber)
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('grox:lastInvoice', result.invoiceNumber)
      }
      setShowReceiptPreview(false)
      clearCart()
      setActiveView('receipt')
    } catch (e: any) {
      if (e?.message?.includes('session') || e?.status === 401) {
        toast.error('Your session expired. Please log in again.')
      } else if (e?.message?.includes('Network') || e?.message?.includes('connection')) {
        toast.error('Network error. Please check your internet and try again.')
      } else {
        toast.error(e?.message || 'Checkout failed. Please try again.')
      }
    } finally {
      setCheckingOut(false)
      // Keep locked for 2 seconds after completion to prevent rapid re-click
      setTimeout(() => setCheckoutInProgress(false), 2000)
    }
  }

  // Keep the F4 hotkey pointed at the freshest checkout closure
  React.useEffect(() => {
    checkoutRef.current = () => {
      if (cart.length === 0) { toast.error('Cart is empty'); return }
      if (cartPaymentMode === 'CREDIT' && !cartCustomer) { toast.error('Customer required for credit'); return }
      confirmCheckout()
    }
  })

  const subtotal = cart.reduce((acc, c) => acc + c.subtotal, 0)
  const totalItems = cart.reduce((acc, c) => acc + c.quantity, 0)
  // Round to 2dp so the POS preview matches exactly what the sale API stores
  const discountAmount = discountSettings.enabled && discountSettings.rate > 0
    ? Math.round((subtotal * discountSettings.rate) / 100 * 100) / 100
    : 0
  const total = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100)

  if (!canScan) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">You don't have permission to use the Point of Sale.</p>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-40 bg-background overflow-hidden flex flex-col">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 h-12 border-b border-border/40 bg-background/80 backdrop-blur shrink-0">
        <div className="flex items-center gap-2">
          <ScanLine className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold">Point of Sale</span>
          <Badge variant="secondary" className="text-[10px]">Fullscreen</Badge>
        </div>
        <div className="flex items-center gap-1">
          {suspendedCarts.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setShowSuspendedCarts(true)} className="text-amber-500">
              <ListOrdered className="h-3.5 w-3.5" /> {suspendedCarts.length} Parked
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={handleExit}>
            <ArrowLeftRight className="h-3.5 w-3.5" /> Exit
          </Button>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-hidden p-4">
        <div className="h-full grid lg:grid-cols-[1fr_1.1fr] gap-4 lg:gap-6">

          {/* LEFT PANEL */}
          <div className="flex flex-col gap-4 overflow-hidden">
            {/* Barcode input */}
            <Card className="shrink-0">
              <CardContent className="p-4">
                <form onSubmit={handleBarcodeEnter} className="space-y-2">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <ScanLine className="h-3.5 w-3.5" /> Scan or Search
                    <button type="button" onClick={() => setScanWholesale(v => !v)}
                      title="Scan mode (F3): Retail adds 1 piece, Wholesale adds 1 pack — scans never open a popup"
                      className={`ml-auto px-2 py-0.5 rounded text-[10px] font-semibold normal-case tracking-normal border transition-colors ${scanWholesale ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/40' : 'bg-muted text-muted-foreground border-border/40'}`}>
                      {scanWholesale ? 'W/S: Wholesale' : 'W/S: Retail'}
                    </button>
                    <kbd className="px-1.5 py-0.5 rounded bg-muted font-mono text-[9px]">F1</kbd>
                  </Label>
                  <div className="relative">
                    <ScanLine className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary" />
                    <Input ref={barcodeRef} value={barcode} onChange={(e) => setBarcode(e.target.value)}
                      placeholder="Scan barcode / type SKU or name → Enter"
                      className="pl-9 h-11 text-sm font-mono" autoComplete="off" autoFocus />
                    {barcode && <button type="button" onClick={() => setBarcode('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
                  </div>
                  <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-2">
                    <span><kbd className="px-1.5 py-0.5 rounded bg-muted font-mono">F2</kbd> search</span>
                    <span><kbd className="px-1.5 py-0.5 rounded bg-muted font-mono">F3</kbd> retail/wholesale</span>
                    <span><kbd className="px-1.5 py-0.5 rounded bg-muted font-mono">F4</kbd> checkout + print</span>
                    <span><kbd className="px-1.5 py-0.5 rounded bg-muted font-mono">F9</kbd> park</span>
                    <span><kbd className="px-1.5 py-0.5 rounded bg-muted font-mono">Esc</kbd> clear</span>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Product grid */}
            <Card className="flex-1 overflow-hidden flex flex-col">
              <CardHeader className="pb-3 shrink-0">
                <div className="flex items-center justify-between gap-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Package2 className="h-4 w-4" /> Products
                    <Badge variant="secondary" className="font-mono text-[10px]">{products.length}</Badge>
                  </CardTitle>
                  <div className="relative flex-1 max-w-xs">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="pl-9 h-9 text-sm" />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex-1 overflow-hidden p-0">
                <div className="h-full overflow-y-auto custom-scroll px-4 pb-4">
                  {loadingProducts ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-36 rounded-lg" />)}
                    </div>
                  ) : products.length === 0 ? (
                    <div className="text-center py-10 text-sm text-muted-foreground">No products match your search.</div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                        {products.slice(0, MAX_GRID_RESULTS).map((p) => {
                          const Icon = getProductIcon(p.name)
                          return (
                            <motion.button key={p.id} whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}
                              onClick={() => resolveProductAdd(p)}
                              className="text-left group relative rounded-lg border border-border/40 bg-card hover:border-primary/40 hover:bg-accent/30 transition-all p-3 overflow-hidden">
                              {/* Product icon */}
                              <div className="aspect-square rounded-md bg-muted/40 mb-2 overflow-hidden flex items-center justify-center">
                                {p.image ? (
                                  <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                                ) : (
                                  <Icon className="h-8 w-8 text-primary/40" />
                                )}
                              </div>
                              <div className="text-xs font-medium line-clamp-2 mb-1">{p.name}</div>
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-semibold text-primary">{formatNGN(p.sellingPrice)}</span>
                                <Badge variant="outline" className="text-[10px] font-mono">{p.currentStock}</Badge>
                              </div>
                              {p.wholesalePackSize > 1 && p.wholesalePrice > 0 && p.wholesalePrice < p.sellingPrice && (
                                <div className="mt-1 text-[10px] text-emerald-500">Wholesale: {formatNGN(p.wholesalePrice)}/pc (pack of {p.wholesalePackSize})</div>
                              )}
                            </motion.button>
                          )
                        })}
                      </div>
                      {/* PERF: rendering the whole catalogue (1,700+ animated
                          cards) froze the POS for seconds. Show the first
                          MAX_GRID_RESULTS cards and tell the cashier the rest
                          are still there — type more to narrow down. */}
                      {products.length > MAX_GRID_RESULTS && (
                        <div className="text-center text-[11px] text-muted-foreground py-3">
                          Showing first {MAX_GRID_RESULTS} of {products.length} products — keep typing to narrow down (scans always work).
                        </div>
                      )}
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* RIGHT PANEL — CART */}
          <div className="flex flex-col overflow-hidden">
            <Card className="glass-strong flex flex-col flex-1 overflow-hidden">
              <CardHeader className="py-2 px-4 border-b border-border/40 shrink-0">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4" /> Cart
                    <Badge variant="secondary" className="font-mono text-[10px]">{totalItems}</Badge>
                    <span className="text-[10px] font-normal text-muted-foreground">({cart.length} lines)</span>
                  </CardTitle>
                  <div className="flex items-center gap-1">
                    {cart.length > 0 && <Button variant="ghost" size="sm" onClick={suspendCart} className="text-amber-500 h-7" title="Park (F9)"><Pause className="h-3.5 w-3.5" /></Button>}
                    {cart.length > 0 && <Button variant="ghost" size="sm" onClick={() => setShowClearDialog(true)} className="text-destructive h-7" title="Clear (Esc)"><Trash2 className="h-3.5 w-3.5" /></Button>}
                  </div>
                </div>
              </CardHeader>

              {/* Customer selector — compact so the item list gets maximum height */}
              <div className="px-3 py-1.5 border-b border-border/40 shrink-0">
                <Select value={cartCustomer?.id || 'walkin'}
                  onValueChange={(v) => { if (v === 'walkin') setCartCustomer(null); else { const c = customers.find(c => c.id === v); if (c) setCartCustomer({ id: c.id, name: c.name }) } }}>
                  <SelectTrigger className="h-8 text-xs"><User className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" /><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="walkin">Walk-in customer</SelectItem>
                    {customers.map(c => <SelectItem key={c.id} value={c.id}>{c.name} — {c.phone}{c.currentBalance > 0 ? ` (owes ${formatNGN(c.currentBalance)})` : ''}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {/* Cart items — NUMBERED */}
              <div className="flex-1 overflow-y-auto custom-scroll px-2 py-1.5 min-h-0">
                {cart.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center text-sm text-muted-foreground py-8">
                    <ShoppingCart className="h-10 w-10 mb-2 opacity-40" />
                    Cart is empty
                    <div className="text-[11px] mt-1">Scan or click a product to add</div>
                  </div>
                ) : (
                  <AnimatePresence initial={false}>
                    {cart.map((item, index) => (
                      <motion.div key={`${item.productId}-${item.type}`} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24 }}
                        className="flex items-center gap-1.5 rounded-md border border-border/40 bg-background/40 mb-1 px-1.5 py-1">
                        <div className="shrink-0 h-5 w-5 rounded-full bg-brand-gradient text-white text-[10px] font-bold flex items-center justify-center">{index + 1}</div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium truncate leading-tight">{item.productName}</div>
                          <div className="text-[9px] text-muted-foreground font-mono leading-tight truncate">
                            {item.sku}{item.type === 'WHOLESALE' ? ` · ${item.packCount}pk × ${formatNGN(item.price)}` : ` · ${formatNGN(item.price)}`}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <Button variant="outline" size="icon" className="h-5 w-5" onClick={() => updateCartQty(item.productId, Math.max(1, item.quantity - (item.type === 'WHOLESALE' ? item.packCount || 1 : 1)), item.type)}><Minus className="h-2.5 w-2.5" /></Button>
                          <Input className="h-5 w-9 text-center text-[11px] px-0.5" value={item.quantity} onChange={(e) => { const n = parseInt(e.target.value, 10); if (!isNaN(n) && n > 0) updateCartQty(item.productId, n, item.type) }} />
                          <Button variant="outline" size="icon" className="h-5 w-5" onClick={() => updateCartQty(item.productId, item.quantity + (item.type === 'WHOLESALE' ? item.packCount || 1 : 1), item.type)}><Plus className="h-2.5 w-2.5" /></Button>
                        </div>
                        <div className="text-xs font-semibold text-right w-20 shrink-0 truncate">{formatNGN(item.subtotal)}</div>
                        <button onClick={() => removeFromCart(item.productId, item.type)} className="text-muted-foreground hover:text-destructive transition-colors shrink-0" title="Remove"><X className="h-3.5 w-3.5" /></button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                )}
              </div>

              {/* Totals + payment + checkout — compact so ≥6 cart lines stay visible */}
              <div className="border-t border-border/40 px-3 py-2 space-y-1.5 shrink-0">
                <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Subtotal</span><span className="font-medium">{formatNGN(subtotal)}</span></div>
                {discountAmount > 0 && (
                  <div className="flex items-center justify-between text-xs text-emerald-600">
                    <span>Discount ({discountSettings.rate}%)</span>
                    <span>−{formatNGN(discountAmount)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-sm font-bold"><span>Total</span><span className="text-primary">{formatNGN(total)}</span></div>
                <div>
                  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground mb-0.5 block">Payment</Label>
                  <div className="grid grid-cols-3 gap-1">
                    {PAYMENT_MODES.map(m => {
                      const Icon = m.icon; const active = cartPaymentMode === m.value; return (
                        <button key={m.value} type="button" onClick={() => setCartPaymentMode(m.value)}
                          className={`flex flex-col items-center gap-0.5 py-1.5 rounded-md border text-[9px] font-medium transition-all ${active ? 'border-primary bg-primary/15 text-primary' : 'border-border/40 text-muted-foreground hover:bg-accent/40'}`}>
                          <Icon className="h-3.5 w-3.5" /><span className="truncate">{m.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
                {canCheckout && (
                  <div className="flex gap-1.5">
                    <Button variant="outline" onClick={() => setShowReceiptPreview(true)} disabled={cart.length === 0 || checkingOut} className="h-10 px-3 shrink-0" title="Receipt preview"><ReceiptIcon className="h-4 w-4" /></Button>
                    <Button
                      onClick={handleCheckoutClick}
                      disabled={cart.length === 0 || checkingOut || checkoutInProgress}
                      className="w-full h-11"
                    >
                      {checkingOut || checkoutInProgress ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <><CheckCircle2 className="h-4 w-4" /> Checkout · {formatNGN(total)}</>
                      )}
                    </Button>
                  </div>
                )}
                {lastInvoice && <Button variant="outline" onClick={() => setActiveView('receipt')} className="w-full h-9 text-xs"><ReceiptIcon className="h-3.5 w-3.5" /> Last: {lastInvoice}</Button>}
                {cartPaymentMode === 'CREDIT' && !cartCustomer && <div className="text-[11px] text-destructive flex items-center gap-1"><AlertCircle className="h-3 w-3" /> Select customer for credit</div>}
              </div>
            </Card>
          </div>
        </div>
      </div>

      {/* Pick product dialog */}
      <Dialog open={pickProductOpen} onOpenChange={setPickProductOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Multiple matches</DialogTitle><DialogDescription>Pick the product to add</DialogDescription></DialogHeader>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[60vh] overflow-y-auto">
            {pickProducts.map(p => {
              const Icon = getProductIcon(p.name); return (
                <button key={p.id} onClick={() => { setPickProductOpen(false); resolveProductAdd(p) }} className="text-left rounded-md border border-border/40 hover:border-primary/40 p-2.5 transition-all">
                  <div className="aspect-square rounded bg-muted/40 mb-2 flex items-center justify-center">
                    {p.image ? <img src={p.image} alt={p.name} className="w-full h-full object-cover rounded" /> : <Icon className="h-7 w-7 text-primary/40" />}
                  </div>
                  <div className="text-xs font-medium line-clamp-2 mb-1">{p.name}</div>
                  <div className="flex justify-between"><span className="text-sm font-semibold text-primary">{formatNGN(p.sellingPrice)}</span><Badge variant="outline" className="text-[10px]">{p.currentStock}</Badge></div>
                </button>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Wholesale dialog */}
      <Dialog open={!!wholesaleProduct} onOpenChange={(o) => !o && setWholesaleProduct(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Retail or Wholesale?</DialogTitle><DialogDescription>{wholesaleProduct?.name}</DialogDescription></DialogHeader>
          {wholesaleProduct && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setWholesaleMode('RETAIL')} className={`text-left rounded-md border p-3 ${wholesaleMode === 'RETAIL' ? 'border-primary bg-primary/10' : 'border-border/40 hover:bg-accent/30'}`}>
                  <div className="text-xs text-muted-foreground">Retail</div><div className="text-base font-semibold">{formatNGN(wholesaleProduct.sellingPrice)}</div><div className="text-[10px] text-muted-foreground">per piece</div>
                </button>
                <button type="button" onClick={() => setWholesaleMode('WHOLESALE')} className={`text-left rounded-md border p-3 ${wholesaleMode === 'WHOLESALE' ? 'border-primary bg-primary/10' : 'border-border/40 hover:bg-accent/30'}`}>
                  <div className="text-xs text-muted-foreground">Wholesale</div><div className="text-base font-semibold text-emerald-500">{formatNGN(effectiveWholesalePrice(wholesaleProduct))}</div><div className="text-[10px] text-muted-foreground">{wholesaleProduct.wholesalePackSize} pcs/pack</div>
                </button>
              </div>
              {wholesaleMode === 'WHOLESALE' && (
                <div className="flex items-center gap-3">
                  <Label className="text-sm shrink-0">Packs</Label>
                  <Input type="number" min={1} value={wholesalePackCount} onChange={(e) => setWholesalePackCount(Math.max(1, parseInt(e.target.value, 10) || 1))} className="w-24 text-center" />
                  <div className="flex-1 text-right">
                    <div className="text-xs text-muted-foreground">{wholesalePackCount} × {wholesaleProduct.wholesalePackSize} = {wholesalePackCount * wholesaleProduct.wholesalePackSize} pcs</div>
                    <div className="font-semibold text-primary">{formatNGN(wholesalePackCount * wholesaleProduct.wholesalePackSize * effectiveWholesalePrice(wholesaleProduct))}</div>
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setWholesaleProduct(null)}>Cancel</Button>
            <Button onClick={commitWholesale}>Add <ArrowRight className="h-4 w-4 ml-1" /></Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clear cart confirm */}
      <AlertDialog open={showClearDialog} onOpenChange={setShowClearDialog}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Clear cart?</AlertDialogTitle><AlertDialogDescription>Remove all {cart.length} item(s)</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => { clearCart(); setShowClearDialog(false); toast.success('Cart cleared') }}>Clear</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Parked carts */}
      <Dialog open={showSuspendedCarts} onOpenChange={setShowSuspendedCarts}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Pause className="h-4 w-4 text-amber-500" /> Parked Carts</DialogTitle><DialogDescription>{suspendedCarts.length} waiting</DialogDescription></DialogHeader>
          <div className="py-2 space-y-2 max-h-[50vh] overflow-y-auto">
            {suspendedCarts.length === 0 ? <div className="text-center py-8 text-sm text-muted-foreground">No parked carts</div> : suspendedCarts.map(c => (
              <div key={c.id} className="rounded-lg border border-border/40 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{c.items.length} items · {formatNGN(c.total)}</div>
                  <div className="text-[10px] text-muted-foreground">{c.customer ? c.customer.name : 'Walk-in'} · {c.paymentMode}</div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => resumeCart(c.id)} disabled={cart.length > 0}>Resume</Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteParkedCart(c.id)}><Trash2 className="h-3 w-3" /></Button>
                </div>
              </div>
            ))}
          </div>
          <DialogFooter><Button variant="ghost" onClick={() => setShowSuspendedCarts(false)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Receipt preview */}
      <Dialog open={showReceiptPreview} onOpenChange={setShowReceiptPreview}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><ReceiptIcon className="h-4 w-4" /> Receipt Preview</DialogTitle><DialogDescription>Review before completing</DialogDescription></DialogHeader>
          <div className="rounded-lg border border-dashed border-border p-4 font-mono text-xs space-y-3">
            <div className="text-center">
              <div className="font-bold text-sm">{DEFAULT_STORE.name}</div>
              <div className="text-[10px] text-muted-foreground">{DEFAULT_STORE.address}</div>
              <div className="text-[10px] text-muted-foreground">{DEFAULT_STORE.phone}</div>
            </div>
            <Separator className="border-dashed" />
            <div className="space-y-1">
              <div className="flex justify-between"><span>Date:</span><span>{formatDateTime(new Date())}</span></div>
              <div className="flex justify-between"><span>Cashier:</span><span>{user?.username || 'System'}</span></div>
              <div className="flex justify-between"><span>Customer:</span><span>{cartCustomer?.name || 'Walk-in'}</span></div>
              <div className="flex justify-between"><span>Payment:</span><span>{PAYMENT_MODES.find(m => m.value === cartPaymentMode)?.label}</span></div>
            </div>
            <Separator className="border-dashed" />
            <div className="space-y-1">
              {cart.map((item, i) => (
                <div key={i}>
                  <div className="flex justify-between"><span className="truncate flex-1">{i + 1}. {item.productName}</span><span>{formatNGN(item.subtotal)}</span></div>
                  <div className="text-[10px] text-muted-foreground pl-4">{item.quantity} × {formatNGN(item.price)}{item.type === 'WHOLESALE' && ` (${item.packCount} packs)`}</div>
                </div>
              ))}
            </div>
            <Separator className="border-dashed" />
            <div className="space-y-1">
              <div className="flex justify-between"><span>Subtotal:</span><span>{formatNGN(subtotal)}</span></div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600"><span>Discount ({discountSettings.rate}%):</span><span>−{formatNGN(discountAmount)}</span></div>
              )}
              <div className="flex justify-between font-bold text-sm"><span>TOTAL:</span><span>{formatNGN(total)}</span></div>
            </div>
            <Separator className="border-dashed" />
            <div className="text-center text-[10px] text-muted-foreground">{DEFAULT_STORE.receiptFooter}</div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowReceiptPreview(false)} disabled={checkingOut}>Cancel</Button>
            <Button
              onClick={confirmCheckout}
              disabled={checkingOut || checkoutInProgress}
              className="flex-1"
            >
              {checkingOut || checkoutInProgress ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <><Printer className="h-4 w-4" /> Confirm & Print</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}