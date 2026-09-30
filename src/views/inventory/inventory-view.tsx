// Grox Supermarket — Inventory view
// Tabs: Stock List | Stock In | Stock Movements | Low Stock
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Warehouse, Search, Package, ArrowDownToLine, ArrowRightLeft, AlertTriangle,
  Plus, Trash2, Loader2, Eye, ChevronDown, ChevronUp, Filter, X, Boxes,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatDateTime, formatNumber, PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface StockRow {
  id: string
  productId: string
  productName: string
  sku: string
  supplierId: string | null
  quantity: number
  stockBalance: number
  costPrice: number
  sellingPrice: number
  wholesalePrice: number
  location: string | null
  minQty: number
  maxQty: number
  isActive: boolean
  categoryId: string | null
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
  currentStock: number
}

interface MovementRow {
  id: string
  productId: string
  productName: string
  sku: string
  type: string
  quantityIn: number
  quantityOut: number
  balanceAfter: number
  costPrice: number
  sellingPrice: number
  referenceType: string
  referenceNumber: string | null
  note: string | null
  recordedBy: string | null
  recordedByName: string | null
  createdAt: string
}

const TYPE_BADGES: Record<string, string> = {
  STOCK_IN: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  STOCK_OUT: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
  SALE: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
  RETURN: 'bg-blue-500/15 text-blue-500 border-blue-500/30',
  ADJUSTMENT: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  STOCK_UPDATE: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  STOCK_DELETED: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
}

export function InventoryView() {
  const { user } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.INVENTORY_VIEW)
  const canStockIn = hasPermission(user?.role || 'CASHIER', PERMISSIONS.INVENTORY_STOCK_IN)
  const canViewLedger = hasPermission(user?.role || 'CASHIER', PERMISSIONS.INVENTORY_LEDGER_VIEW)

  const [tab, setTab] = React.useState('list')

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertTriangle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view inventory.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Warehouse className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Inventory</h2>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="list"><Boxes className="h-3.5 w-3.5" /> Stock List</TabsTrigger>
          <TabsTrigger value="in" disabled={!canStockIn}><ArrowDownToLine className="h-3.5 w-3.5" /> Stock In</TabsTrigger>
          <TabsTrigger value="movements" disabled={!canViewLedger}><ArrowRightLeft className="h-3.5 w-3.5" /> Movements</TabsTrigger>
          <TabsTrigger value="low"><AlertTriangle className="h-3.5 w-3.5" /> Low Stock</TabsTrigger>
        </TabsList>

        <TabsContent value="list">
          <StockListTab onReorder={() => setTab('in')} />
        </TabsContent>
        <TabsContent value="in">
          {canStockIn ? <StockInTab /> : <AccessRestricted />}
        </TabsContent>
        <TabsContent value="movements">
          {canViewLedger ? <MovementsTab /> : <AccessRestricted />}
        </TabsContent>
        <TabsContent value="low">
          <LowStockTab onReorder={() => setTab('in')} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function AccessRestricted() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <AlertTriangle className="h-12 w-12 text-muted-foreground mb-3" />
      <h3 className="text-lg font-semibold">Access restricted</h3>
      <p className="text-sm text-muted-foreground mt-1">
        You don't have permission for this section.
      </p>
    </div>
  )
}

// ===== Stock List Tab =====
function StockListTab({ onReorder }: { onReorder: () => void }) {
  const [stocks, setStocks] = React.useState<StockRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState('')
  const [selected, setSelected] = React.useState<StockRow | null>(null)
  const [movements, setMovements] = React.useState<MovementRow[]>([])
  const [loadingMov, setLoadingMov] = React.useState(false)

  const fetch = React.useCallback(() => {
    setLoading(true)
    api.get<StockRow[]>('/api/stock')
      .then(setStocks)
      .finally(() => setLoading(false))
  }, [])

  React.useEffect(() => { fetch() }, [fetch])

  const filtered = React.useMemo(() => {
    if (!search.trim()) return stocks
    const q = search.toLowerCase()
    return stocks.filter((s) =>
      s.productName.toLowerCase().includes(q) ||
      s.sku.toLowerCase().includes(q))
  }, [stocks, search])

  async function openDetail(s: StockRow) {
    setSelected(s)
    setLoadingMov(true)
    try {
      const m = await api.get<MovementRow[]>('/api/stock/movements', { query: { productId: s.productId } })
      setMovements(m)
    } catch {
      setMovements([])
    } finally {
      setLoadingMov(false)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <Boxes className="h-4 w-4" /> Stock List
            <Badge variant="secondary" className="text-[10px] font-mono">{stocks.length}</Badge>
          </CardTitle>
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product / SKU"
              className="pl-8 h-9 text-sm"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="space-y-2 p-4">
            {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            No stock records.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="text-right">Selling</TableHead>
                <TableHead className="text-right hidden md:table-cell">Wholesale</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((s, i) => {
                const low = s.quantity <= s.minQty
                return (
                  <motion.tr
                    key={s.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.015, 0.2) }}
                    className="cursor-pointer hover:bg-accent/40"
                    onClick={() => openDetail(s)}
                  >
                    <TableCell>
                      <div className="text-sm font-medium">{s.productName}</div>
                      <div className="text-[10px] text-muted-foreground font-mono">{s.sku}</div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="font-semibold">{formatNumber(s.quantity)}</div>
                      {low && (
                        <Badge variant="outline" className="text-[10px] bg-amber-500/15 text-amber-500 border-amber-500/30">
                          Low
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-sm">{formatNGN(s.costPrice)}</TableCell>
                    <TableCell className="text-right text-sm">{formatNGN(s.sellingPrice)}</TableCell>
                    <TableCell className="text-right text-sm hidden md:table-cell">{formatNGN(s.wholesalePrice)}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => {
                        e.stopPropagation(); openDetail(s)
                      }}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </motion.tr>
                )
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>

      {/* Detail drawer */}
      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle>{selected.productName}</SheetTitle>
                <div className="text-xs text-muted-foreground font-mono">{selected.sku}</div>
              </SheetHeader>
              <div className="px-4 pb-6 space-y-4">
                {/* Stats */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-md border border-border/40 p-3">
                    <div className="text-[10px] uppercase text-muted-foreground">Live quantity</div>
                    <div className="text-xl font-bold">{formatNumber(selected.quantity)}</div>
                  </div>
                  <div className="rounded-md border border-border/40 p-3">
                    <div className="text-[10px] uppercase text-muted-foreground">Min / Max</div>
                    <div className="text-sm font-semibold mt-1">
                      {selected.minQty} / {selected.maxQty || '∞'}
                    </div>
                  </div>
                  <div className="rounded-md border border-border/40 p-3">
                    <div className="text-[10px] uppercase text-muted-foreground">Cost price</div>
                    <div className="text-sm font-semibold">{formatNGN(selected.costPrice)}</div>
                  </div>
                  <div className="rounded-md border border-border/40 p-3">
                    <div className="text-[10px] uppercase text-muted-foreground">Selling price</div>
                    <div className="text-sm font-semibold text-primary">{formatNGN(selected.sellingPrice)}</div>
                  </div>
                  <div className="rounded-md border border-border/40 p-3 col-span-2">
                    <div className="text-[10px] uppercase text-muted-foreground">Wholesale (per pack)</div>
                    <div className="text-sm font-semibold text-emerald-500">{formatNGN(selected.wholesalePrice)}</div>
                  </div>
                </div>

                {selected.quantity <= selected.minQty && (
                  <Button variant="outline" size="sm" onClick={onReorder} className="w-full">
                    <Plus className="h-3.5 w-3.5" /> Reorder stock
                  </Button>
                )}

                {/* Movements */}
                <div>
                  <div className="text-[10px] uppercase text-muted-foreground mb-2">Recent movements</div>
                  {loadingMov ? (
                    <div className="space-y-1">
                      {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-8 rounded" />)}
                    </div>
                  ) : movements.length === 0 ? (
                    <div className="text-center py-4 text-xs text-muted-foreground">
                      No movements yet.
                    </div>
                  ) : (
                    <div className="rounded-md border border-border/40 overflow-hidden max-h-[40vh] overflow-y-auto custom-scroll">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead className="text-right">In</TableHead>
                            <TableHead className="text-right">Out</TableHead>
                            <TableHead className="text-right">Bal</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {movements.slice(0, 30).map((m) => (
                            <TableRow key={m.id}>
                              <TableCell className="text-xs">{formatDateTime(m.createdAt)}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={`text-[10px] ${TYPE_BADGES[m.type] || ''}`}>
                                  {m.type.replace(/_/g, ' ')}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right text-emerald-500 text-xs">
                                {m.quantityIn > 0 ? `+${m.quantityIn}` : ''}
                              </TableCell>
                              <TableCell className="text-right text-rose-500 text-xs">
                                {m.quantityOut > 0 ? `-${m.quantityOut}` : ''}
                              </TableCell>
                              <TableCell className="text-right text-xs font-medium">{m.balanceAfter}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Card>
  )
}

// ===== Stock In Tab =====
function StockInTab() {
  const [suppliers, setSuppliers] = React.useState<Supplier[]>([])
  const [products, setProducts] = React.useState<Product[]>([])
  const [supplierId, setSupplierId] = React.useState<string>('none')
  const [reference, setReference] = React.useState('')
  const [note, setNote] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [searchResults, setSearchResults] = React.useState<Product[]>([])
  const [cart, setCart] = React.useState<Array<{
    productId: string
    productName: string
    sku: string
    quantity: number
    costPrice: number
    sellingPrice: number
    wholesalePrice: number
  }>>([])
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    api.get<Supplier[]>('/api/suppliers').then(setSuppliers).catch(() => {})
    api.get<Product[]>('/api/products').then(setProducts).catch(() => {})
    // Auto-gen reference number
    setReference(`PO-${Date.now().toString(36).toUpperCase()}`)
  }, [])

  React.useEffect(() => {
    if (!search.trim()) {
      setSearchResults([])
      return
    }
    const q = search.toLowerCase()
    setSearchResults(
      products
        .filter((p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q))
        .slice(0, 6),
    )
  }, [search, products])

  function addProduct(p: Product) {
    if (cart.some((c) => c.productId === p.productId)) {
      toast.info('Already in receiving cart — adjust quantity below')
      return
    }
    setCart((c) => [
      ...c,
      {
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        quantity: 1,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        wholesalePrice: p.wholesalePrice,
      },
    ])
    setSearch('')
    setSearchResults([])
  }

  function updateItem(productId: string, field: 'quantity' | 'costPrice' | 'sellingPrice' | 'wholesalePrice', value: number) {
    setCart((c) => c.map((it) => (it.productId === productId ? { ...it, [field]: value } : it)))
  }

  function removeItem(productId: string) {
    setCart((c) => c.filter((it) => it.productId !== productId))
  }

  async function submit() {
    if (cart.length === 0) {
      toast.error('Add at least one item to receive')
      return
    }
    for (const it of cart) {
      if (it.quantity <= 0) {
        toast.error(`${it.productName}: quantity must be greater than 0`)
        return
      }
    }
    setSubmitting(true)
    try {
      await api.post('/api/stock', {
        items: cart.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          costPrice: it.costPrice,
          sellingPrice: it.sellingPrice,
          wholesalePrice: it.wholesalePrice,
          supplierId: supplierId !== 'none' ? supplierId : undefined,
        })),
        referenceNumber: reference.trim() || undefined,
        note: note.trim() || undefined,
      })
      toast.success(`Stock received (${cart.length} item(s))`)
      setCart([])
      setNote('')
      setReference(`PO-${Date.now().toString(36).toUpperCase()}`)
    } catch {
      // toast handled
    } finally {
      setSubmitting(false)
    }
  }

  const totalCost = cart.reduce((acc, it) => acc + it.quantity * it.costPrice, 0)

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-4">
      {/* Left: search + receiving cart */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ArrowDownToLine className="h-4 w-4" /> Receive Stock
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Search box */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product to add…"
              className="pl-9"
            />
            {searchResults.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 z-20 rounded-md border border-border bg-popover shadow-md overflow-hidden">
                {searchResults.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => addProduct(p)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-accent flex items-center justify-between"
                  >
                    <div>
                      <div className="font-medium">{p.name}</div>
                      <div className="text-[10px] text-muted-foreground font-mono">{p.sku}</div>
                    </div>
                    <Badge variant="outline" className="text-[10px]">{p.currentStock} in stock</Badge>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Receiving cart */}
          {cart.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              <Package className="h-8 w-8 mx-auto mb-2 opacity-40" />
              Add products to receive above.
            </div>
          ) : (
            <div className="rounded-md border border-border/40 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="w-20 text-right">Qty</TableHead>
                    <TableHead className="w-24 text-right">Cost</TableHead>
                    <TableHead className="w-24 text-right hidden sm:table-cell">Selling</TableHead>
                    <TableHead className="w-24 text-right hidden sm:table-cell">Wholesale</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cart.map((it) => (
                    <TableRow key={it.productId}>
                      <TableCell>
                        <div className="text-sm font-medium">{it.productName}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{it.sku}</div>
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min={1}
                          value={it.quantity}
                          onChange={(e) => updateItem(it.productId, 'quantity', Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="h-8 w-16 text-right text-sm"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          value={it.costPrice}
                          onChange={(e) => updateItem(it.productId, 'costPrice', parseFloat(e.target.value) || 0)}
                          className="h-8 w-20 text-right text-sm"
                        />
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Input
                          type="number"
                          step="0.01"
                          value={it.sellingPrice}
                          onChange={(e) => updateItem(it.productId, 'sellingPrice', parseFloat(e.target.value) || 0)}
                          className="h-8 w-20 text-right text-sm"
                        />
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Input
                          type="number"
                          step="0.01"
                          value={it.wholesalePrice}
                          onChange={(e) => updateItem(it.productId, 'wholesalePrice', parseFloat(e.target.value) || 0)}
                          className="h-8 w-20 text-right text-sm"
                        />
                      </TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => removeItem(it.productId)}>
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right: meta + submit */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Supplier</Label>
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No supplier</SelectItem>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Reference</Label>
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="font-mono text-xs"
            />
          </div>
          <div>
            <Label className="text-xs uppercase text-muted-foreground mb-1.5 block">Note (optional)</Label>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Monday delivery"
            />
          </div>
          <div className="rounded-md bg-muted/40 p-3 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Items</span>
              <span>{cart.length}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>Total cost</span>
              <span className="text-primary">{formatNGN(totalCost)}</span>
            </div>
          </div>
          <Button onClick={submit} disabled={submitting || cart.length === 0} className="w-full glow-primary">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
            Receive Stock
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

// ===== Movements Tab =====
function MovementsTab() {
  const [movements, setMovements] = React.useState<MovementRow[]>([])
  const [loading, setLoading] = React.useState(true)
  const [type, setType] = React.useState('ALL')
  const [startDate, setStartDate] = React.useState('')
  const [endDate, setEndDate] = React.useState('')

  const fetch = React.useCallback(() => {
    setLoading(true)
    const query: Record<string, string> = {}
    if (type !== 'ALL') query.type = type
    if (startDate) query.startDate = startDate
    if (endDate) query.endDate = endDate
    api.get<MovementRow[]>('/api/stock/movements', { query })
      .then(setMovements)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [type, startDate, endDate])

  React.useEffect(() => { fetch() }, [fetch])

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <CardTitle className="text-base flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4" /> Stock Movements
            <Badge variant="secondary" className="text-[10px] font-mono">{movements.length}</Badge>
          </CardTitle>
          <div className="flex flex-wrap gap-2 items-end">
            <div>
              <label className="text-[10px] uppercase text-muted-foreground block mb-1">Type</label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="h-9 w-32 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All</SelectItem>
                  <SelectItem value="STOCK_IN">Stock In</SelectItem>
                  <SelectItem value="STOCK_OUT">Stock Out</SelectItem>
                  <SelectItem value="SALE">Sale</SelectItem>
                  <SelectItem value="RETURN">Return</SelectItem>
                  <SelectItem value="ADJUSTMENT">Adjustment</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[10px] uppercase text-muted-foreground block mb-1">From</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 w-36 text-xs" />
            </div>
            <div>
              <label className="text-[10px] uppercase text-muted-foreground block mb-1">To</label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 w-36 text-xs" />
            </div>
            <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => { setType('ALL'); setStartDate(''); setEndDate('') }}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="space-y-2 p-4">
            {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}
          </div>
        ) : movements.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            No movements found.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">In</TableHead>
                <TableHead className="text-right">Out</TableHead>
                <TableHead className="text-right">Bal</TableHead>
                <TableHead className="hidden md:table-cell">Reference</TableHead>
                <TableHead className="hidden md:table-cell">By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.slice(0, 200).map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="text-xs">{formatDateTime(m.createdAt)}</TableCell>
                  <TableCell>
                    <div className="text-sm font-medium">{m.productName}</div>
                    <div className="text-[10px] text-muted-foreground font-mono">{m.sku}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[10px] ${TYPE_BADGES[m.type] || ''}`}>
                      {m.type.replace(/_/g, ' ')}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-emerald-500 text-xs">
                    {m.quantityIn > 0 ? `+${m.quantityIn}` : ''}
                  </TableCell>
                  <TableCell className="text-right text-rose-500 text-xs">
                    {m.quantityOut > 0 ? `-${m.quantityOut}` : ''}
                  </TableCell>
                  <TableCell className="text-right font-medium text-xs">{m.balanceAfter}</TableCell>
                  <TableCell className="hidden md:table-cell text-xs font-mono">{m.referenceNumber || '-'}</TableCell>
                  <TableCell className="hidden md:table-cell text-xs">{m.recordedByName || '-'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

// ===== Low Stock Tab =====
function LowStockTab({ onReorder }: { onReorder: () => void }) {
  const [rows, setRows] = React.useState<StockRow[]>([])
  const [loading, setLoading] = React.useState(true)

  React.useEffect(() => {
    setLoading(true)
    api.get<StockRow[]>('/api/stock', { query: { lowStock: 'true' } })
      .then(setRows)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [])

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-500" /> Low Stock Items
          <Badge variant="secondary" className="text-[10px] font-mono bg-amber-500/15 text-amber-500 border-amber-500/30">
            {rows.length}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="space-y-2 p-4">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            <Filter className="h-8 w-8 mx-auto mb-2 opacity-40" />
            All stock levels are healthy.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Current</TableHead>
                <TableHead className="text-right">Min</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <div className="text-sm font-medium">{r.productName}</div>
                    <div className="text-[10px] text-muted-foreground font-mono">{r.sku}</div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge variant="outline" className="text-[10px] bg-rose-500/15 text-rose-500 border-rose-500/30 font-mono">
                      {r.quantity}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-sm">{r.minQty}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" onClick={onReorder}>
                      <Plus className="h-3 w-3" /> Reorder
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
