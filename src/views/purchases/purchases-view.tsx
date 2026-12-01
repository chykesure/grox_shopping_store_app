// Grox Supermarket — Purchases view
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  ClipboardList, Plus, Search, Loader2, AlertCircle, Eye, X,
  ChevronLeft, ChevronRight,
  Truck, CheckCircle2, XCircle, Package2, Save, ArrowLeftRight,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatDateTime, PERMISSIONS, hasPermission,
} from '@/lib/constants'
import type { PurchaseStatus } from '@/lib/types'

interface PurchaseItem {
  productId: string
  productName: string
  sku: string
  quantity: number
  costPrice: number
  subtotal: number
}

interface Purchase {
  id: string
  reference: string
  supplierId: string
  supplierName: string
  items: PurchaseItem[]
  total: number
  status: PurchaseStatus
  note: string | null
  createdAt: string
  updatedAt: string
}

interface Supplier {
  id: string
  name: string
}

interface Product {
  id: string
  name: string
  sku: string
  costPrice: number
  sellingPrice: number
  wholesalePrice: number
  wholesalePackSize: number
  currentStock?: number
}

const STATUS_BADGES: Record<string, string> = {
  PENDING: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  COMPLETED: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  CANCELLED: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
}

export function PurchasesView() {
  const {user, permissions } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.PURCHASES_VIEW, permissions)
  const canManage = hasPermission(user?.role || 'CASHIER', PERMISSIONS.PURCHASES_MANAGE, permissions)

  const [purchases, setPurchases] = React.useState<Purchase[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [selected, setSelected] = React.useState<Purchase | null>(null)
  const [showCreate, setShowCreate] = React.useState(false)
  const [page, setPage] = React.useState(1)

  const fetch = React.useCallback(() => {
    setLoading(true)
    api.get<Purchase[]>('/api/purchases')
      .then(setPurchases)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [])

  React.useEffect(() => {
    if (canView) fetch()
  }, [fetch, canView])

  const filtered = React.useMemo(() => {
    if (!search.trim()) return purchases
    const q = search.toLowerCase()
    return purchases.filter((p) =>
      p.reference.toLowerCase().includes(q) ||
      p.supplierName.toLowerCase().includes(q))
  }, [purchases, search])

  const PAGE_SIZE = 20
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageData = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  React.useEffect(() => { setPage(1) }, [search])

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view purchases.
        </p>
      </div>
    )
  }

  if (showCreate) {
    return <NewPurchaseFullscreen onExit={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); fetch() }} />
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold tracking-tight">Purchases</h2>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="h-3.5 w-3.5" /> New Purchase
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardList className="h-4 w-4" /> Purchase Orders
              <Badge variant="secondary" className="text-[10px] font-mono">{filtered.length}</Badge>
            </CardTitle>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search reference / supplier"
                className="pl-8 h-9 text-sm w-56"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
            </div>
          ) : pageData.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              <ClipboardList className="h-8 w-8 mx-auto mb-2 opacity-40" />
              No purchase orders yet.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="hidden md:table-cell">Date</TableHead>
                  <TableHead className="text-right">Items</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageData.map((p, i) => (
                  <motion.tr
                    key={p.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.01, 0.15) }}
                    className="cursor-pointer hover:bg-accent/40"
                    onClick={() => setSelected(p)}
                  >
                    <TableCell className="font-mono text-xs">{p.reference}</TableCell>
                    <TableCell className="text-sm">{p.supplierName}</TableCell>
                    <TableCell className="hidden md:table-cell text-xs">{formatDateTime(p.createdAt)}</TableCell>
                    <TableCell className="text-right text-xs">{p.items.length}</TableCell>
                    <TableCell className="text-right font-semibold">{formatNGN(p.total)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[10px] ${STATUS_BADGES[p.status] || ''}`}>
                        {p.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => {
                        e.stopPropagation(); setSelected(p)
                      }}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </motion.tr>
                ))}
              </TableBody>
            </Table>
          )}

          {filtered.length > PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
              <div className="text-xs text-muted-foreground">
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length}
              </div>
              <div className="flex gap-1">
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={currentPage === 1} onClick={() => setPage(p => p - 1)}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <div className="flex items-center px-2 text-xs">{currentPage} / {totalPages}</div>
                <Button variant="outline" size="icon" className="h-7 w-7" disabled={currentPage >= totalPages} onClick={() => setPage(p => p + 1)}>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4" />
                  {selected.reference}
                </SheetTitle>
                <div className="text-xs text-muted-foreground">
                  {formatDateTime(selected.createdAt)} · {selected.supplierName}
                </div>
              </SheetHeader>
              <div className="px-4 pb-6 space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Supplier</div>
                    <div className="font-medium flex items-center gap-1.5"><Truck className="h-3 w-3" /> {selected.supplierName}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-muted-foreground">Status</div>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGES[selected.status] || ''}`}>
                      {selected.status}
                    </Badge>
                  </div>
                  <div className="col-span-2">
                    <div className="text-[10px] uppercase text-muted-foreground">Note</div>
                    <div className="text-sm">{selected.note || '—'}</div>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] uppercase text-muted-foreground mb-2">Items</div>
                  <div className="rounded-md border border-border/40 overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Product</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">Cost</TableHead>
                          <TableHead className="text-right">Subtotal</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selected.items.map((it, idx) => (
                          <TableRow key={idx}>
                            <TableCell>
                              <div className="text-sm">{it.productName}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">{it.sku}</div>
                            </TableCell>
                            <TableCell className="text-right">{it.quantity}</TableCell>
                            <TableCell className="text-right">{formatNGN(it.costPrice)}</TableCell>
                            <TableCell className="text-right font-medium">{formatNGN(it.subtotal)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                <div className="flex justify-between text-base font-bold pt-1">
                  <span>Total</span>
                  <span className="text-primary">{formatNGN(selected.total)}</span>
                </div>

                {canManage && selected.status === 'PENDING' && (
                  <div className="flex gap-2 pt-2">
                    <Button
                      variant="outline"
                      className="flex-1 text-emerald-500"
                      onClick={async () => {
                        try {
                          await api.put(`/api/purchases/${selected.id}`, { status: 'COMPLETED' })
                          toast.success('Purchase marked completed')
                          setSelected(null)
                          fetch()
                        } catch { /* handled */ }
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Mark Completed
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1 text-rose-500"
                      onClick={async () => {
                        try {
                          await api.delete(`/api/purchases/${selected.id}`)
                          toast.success('Purchase cancelled')
                          setSelected(null)
                          fetch()
                        } catch { /* handled */ }
                      }}
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

// ===== Fullscreen New Purchase Page (like POS) =====
function NewPurchaseFullscreen({ onExit, onCreated }: {
  onExit: () => void
  onCreated: () => void
}) {
  const [suppliers, setSuppliers] = React.useState<Supplier[]>([])
  const [products, setProducts] = React.useState<Product[]>([])
  const [supplierId, setSupplierId] = React.useState('')
  const [reference, setReference] = React.useState('')
  const [note, setNote] = React.useState('')
  const [commitStock, setCommitStock] = React.useState(true)
  const [cart, setCart] = React.useState<Array<{
    productId: string; productName: string; sku: string
    quantity: number; costPrice: number; sellingPrice: number
    wholesalePrice: number; wholesalePackSize: number
  }>>([])
  const [search, setSearch] = React.useState('')
  const [searchResults, setSearchResults] = React.useState<Product[]>([])
  const [submitting, setSubmitting] = React.useState(false)
  const [showConfirm, setShowConfirm] = React.useState(false)

  React.useEffect(() => {
    api.get<any>('/api/suppliers').then(res => {
      setSuppliers(Array.isArray(res) ? res : (res?.items || res?.data || res?.suppliers || []))
    }).catch(() => { })
    api.get<any>('/api/products', { query: { includeInactive: 'true' } }).then(res => {
      setProducts(Array.isArray(res) ? res : (res?.items || res?.data || []))
    }).catch(() => { })
    setReference(`PUR-${Date.now().toString(36).toUpperCase()}`)
  }, [])

  React.useEffect(() => {
    if (!search.trim()) { setSearchResults([]); return }
    const q = search.toLowerCase()
    setSearchResults(products.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 8))
  }, [search, products])

  function addProduct(p: Product) {
    if (cart.some(c => c.productId === p.id)) { toast.info('Already added â€" adjust quantity below'); return }
    setCart(c => [...c, {
      productId: p.id, productName: p.name, sku: p.sku,
      quantity: 1, costPrice: p.costPrice,
      sellingPrice: p.sellingPrice || 0,
      wholesalePrice: p.wholesalePrice || 0,
      wholesalePackSize: p.wholesalePackSize || 1,
    }])
    setSearch(''); setSearchResults([])
  }

  function updateLine(productId: string, field: 'quantity' | 'costPrice' | 'sellingPrice', value: number) {
    setCart(c => c.map(l => l.productId === productId ? { ...l, [field]: value } : l))
  }

  function removeLine(productId: string) {
    setCart(c => c.filter(l => l.productId !== productId))
  }

  async function submit() {
    if (!supplierId) { toast.error('Pick a supplier'); return }
    if (cart.length === 0) { toast.error('Add at least one item'); return }
    for (const l of cart) {
      if (l.quantity <= 0 || l.costPrice < 0) { toast.error(`Invalid quantity or cost for ${l.productName}`); return }
    }
    setShowConfirm(true)
  }

  async function confirmSubmit() {
    setShowConfirm(false)
    setSubmitting(true)
    try {
      await api.post('/api/purchases', {
        supplierId,
        items: cart.map(l => ({
          productId: l.productId,
          quantity: l.quantity,
          costPrice: l.costPrice,
          sellingPrice: l.sellingPrice,
        })),
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
        commitStock,
      })
      toast.success('Purchase created')
      onCreated()
    } catch (e: any) {
      // Surface the real server error — a silent catch here used to make big
      // purchases look like the app simply refused to proceed.
      toast.error(e?.message || 'Purchase failed — please try again')
    } finally { setSubmitting(false) }
  }

  const totalCost = cart.reduce((acc, l) => acc + l.quantity * l.costPrice, 0)
  const supplierName = (Array.isArray(suppliers) ? suppliers : []).find(s => s.id === supplierId)?.name || '—'

  return (
    <div className="fixed inset-0 z-40 bg-background overflow-hidden flex flex-col">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 h-12 border-b border-border/40 bg-background/80 backdrop-blur shrink-0">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-primary" />
          <span className="text-sm font-semibold">New Purchase Order</span>
          <Badge variant="secondary" className="text-[10px]">Fullscreen</Badge>
        </div>
        <Button variant="ghost" size="sm" onClick={onExit}>
          <ArrowLeftRight className="h-3.5 w-3.5" /> Exit
        </Button>
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid lg:grid-cols-[1fr_340px] gap-4 max-w-7xl mx-auto h-full">
          {/* LEFT — search + cart */}
          <div className="flex flex-col gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search product to add…"
                className="pl-9 h-11 text-sm"
                autoFocus
              />
              {searchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 z-30 rounded-md border border-border bg-popover shadow-md overflow-hidden max-h-72 overflow-y-auto">
                  {searchResults.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => addProduct(p)}
                      className="w-full text-left px-3 py-2.5 text-sm hover:bg-accent flex items-center justify-between border-b border-border/30 last:border-0"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{p.name}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{p.sku}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <Badge variant="outline" className={`text-[10px] ${(p.currentStock ?? 0) <= 0 ? 'bg-rose-500/10 text-rose-500 border-rose-500/30' : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'}`}>
                          {p.currentStock ?? 0} in stock
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">{formatNGN(p.costPrice)}</Badge>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {cart.length === 0 ? (
              <Card className="flex-1 flex items-center justify-center">
                <div className="text-center py-10 text-sm text-muted-foreground">
                  <Package2 className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  Add products to purchase above.
                </div>
              </Card>
            ) : (
              <Card className="flex-1 overflow-hidden flex flex-col">
                <CardHeader className="pb-3 shrink-0">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Package2 className="h-4 w-4" /> Purchase Items
                    <Badge variant="secondary" className="text-[10px] font-mono">{cart.length}</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex-1 overflow-auto p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8 text-center">S/N</TableHead>
                        <TableHead>Product</TableHead>
                        <TableHead className="w-20 text-right">Qty</TableHead>
                        <TableHead className="w-24 text-right">Cost</TableHead>
                        <TableHead className="w-24 text-right">Selling</TableHead>
                        <TableHead className="w-16 text-center">Wholesale</TableHead>
                        <TableHead className="w-12 text-center">Pack</TableHead>
                        <TableHead className="w-16 text-right">Markup %</TableHead>
                        <TableHead className="w-24 text-right">Amount</TableHead>
                        <TableHead className="w-24 text-right">Projected</TableHead>
                        <TableHead className="w-10" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {cart.map((l, idx) => {
                        const markup = l.costPrice > 0 ? ((l.sellingPrice - l.costPrice) / l.costPrice) * 100 : 0
                        const hasWholesale = l.wholesalePackSize > 1 && l.wholesalePrice > 0 && l.wholesalePrice < l.sellingPrice
                        const amount = l.quantity * l.costPrice
                        const projected = l.quantity * l.sellingPrice
                        return (
                          <TableRow key={l.productId}>
                            <TableCell className="text-center text-xs text-muted-foreground font-mono">{idx + 1}</TableCell>
                            <TableCell>
                              <div className="text-sm font-medium">{l.productName}</div>
                              <div className="text-[10px] text-muted-foreground font-mono">{l.sku}</div>
                            </TableCell>
                            <TableCell>
                              <Input type="number" min={1} value={l.quantity}
                                onChange={(e) => updateLine(l.productId, 'quantity', Math.max(1, parseInt(e.target.value, 10) || 1))}
                                className="h-8 w-16 text-right text-sm" />
                            </TableCell>
                            <TableCell>
                              <Input type="number" step="0.01" value={l.costPrice}
                                onChange={(e) => updateLine(l.productId, 'costPrice', Math.max(0, parseFloat(e.target.value) || 0))}
                                className="h-8 w-20 text-right text-sm" />
                            </TableCell>
                            <TableCell>
                              <Input type="number" step="0.01" value={l.sellingPrice}
                                onChange={(e) => updateLine(l.productId, 'sellingPrice', Math.max(0, parseFloat(e.target.value) || 0))}
                                className="h-8 w-20 text-right text-sm" />
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge variant="outline" className={`text-[10px] ${hasWholesale ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30' : 'bg-muted text-muted-foreground'}`}>
                                {hasWholesale ? 'YES' : 'NO'}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center text-xs font-mono">{l.wholesalePackSize > 1 ? l.wholesalePackSize : '—'}</TableCell>
                            <TableCell className="text-right text-xs font-mono">{markup.toFixed(2)}%</TableCell>
                            <TableCell className="text-right text-sm font-medium">{formatNGN(amount)}</TableCell>
                            <TableCell className="text-right text-sm font-medium text-primary">{formatNGN(projected)}</TableCell>
                            <TableCell>
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => removeLine(l.productId)}>
                                <X className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </div>

          {/* RIGHT — details panel */}
          <div className="space-y-3">
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-base">Details</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Supplier</Label>
                  <Select value={supplierId} onValueChange={setSupplierId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select supplier…" /></SelectTrigger>
                    <SelectContent>
                      {(Array.isArray(suppliers) ? suppliers : []).map(s => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Reference</Label>
                  <Input value={reference} onChange={(e) => setReference(e.target.value)} className="font-mono text-xs" />
                </div>
                <div>
                  <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Note (optional)</Label>
                  <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
                <div className="flex items-center justify-between rounded-md bg-muted/40 p-3">
                  <div>
                    <div className="text-sm font-medium flex items-center gap-1.5">
                      <Package2 className="h-3.5 w-3.5" /> Commit stock
                    </div>
                    <div className="text-[10px] text-muted-foreground">Add to inventory immediately</div>
                  </div>
                  <Switch checked={commitStock} onCheckedChange={setCommitStock} />
                </div>
                <div className="rounded-md bg-muted/40 p-3 flex justify-between text-sm">
                  <span className="text-muted-foreground">Total cost</span>
                  <span className="font-bold text-primary text-base">{formatNGN(totalCost)}</span>
                </div>
                <Button onClick={submit} disabled={submitting || !supplierId || cart.length === 0} className="w-full">
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Create Purchase
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Confirm Purchase modal — styled AlertDialog, NOT window.confirm */}
      <AlertDialog open={showConfirm} onOpenChange={setShowConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Confirm Purchase
            </AlertDialogTitle>
            <AlertDialogDescription>
              Review the details below before committing this purchase.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 text-sm py-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Supplier</span>
              <span className="font-medium">{supplierName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Items</span>
              <span className="font-medium">{cart.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Reference</span>
              <span className="font-mono text-xs">{reference}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Commit stock</span>
              <span className="font-medium">{commitStock ? 'Yes' : 'No'}</span>
            </div>
            <div className="flex justify-between text-base font-bold pt-2 border-t border-border/40">
              <span>Total Cost</span>
              <span className="text-primary">{formatNGN(totalCost)}</span>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmSubmit}
              disabled={submitting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Confirm & Create
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}