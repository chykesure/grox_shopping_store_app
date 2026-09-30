// Grox Supermarket — Product Ledger view (single-product running balance)
'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import {
  BookText, Search, Package, TrendingDown, TrendingUp, Calendar,
  AlertCircle, Loader2,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { api } from '@/lib/fetcher'
import { useAuth } from '@/components/auth-provider'
import {
  formatNGN, formatDateTime, formatNumber, PERMISSIONS, hasPermission,
} from '@/lib/constants'

interface MovementRow {
  id: string
  productId: string
  productName: string
  sku: string
  type: string
  quantityIn: number
  quantityOut: number
  balanceAfter: number
  referenceType: string
  referenceNumber: string | null
  note: string | null
  recordedByName: string | null
  createdAt: string
}

interface ProductRow {
  id: string
  name: string
  sku: string
  currentStock: number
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

export function ProductLedgerView() {
  const { user } = useAuth()
  const canView = hasPermission(user?.role || 'CASHIER', PERMISSIONS.INVENTORY_LEDGER_VIEW)

  const [products, setProducts] = React.useState<ProductRow[]>([])
  const [search, setSearch] = React.useState('')
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [movements, setMovements] = React.useState<MovementRow[]>([])
  const [loading, setLoading] = React.useState(false)
  const [loadingMov, setLoadingMov] = React.useState(false)
  const [stockNow, setStockNow] = React.useState<number | null>(null)

  React.useEffect(() => {
    if (!canView) return
    setLoading(true)
    api.get<ProductRow[]>('/api/products')
      .then(setProducts)
      .finally(() => setLoading(false))
      .catch(() => setLoading(false))
  }, [canView])

  const filtered = React.useMemo(() => {
    if (!search.trim()) return products.slice(0, 50)
    const q = search.toLowerCase()
    return products
      .filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
      .slice(0, 50)
  }, [products, search])

  async function loadMovements(productId: string) {
    setSelectedId(productId)
    setLoadingMov(true)
    setMovements([])
    try {
      // Fetch stock balance + movements
      const [stockRes, movRes] = await Promise.all([
        api.get<{ quantity: number }>('/api/stock/balance', { silentError: true }).catch(() => null),
        api.get<MovementRow[]>('/api/stock/movements', { query: { productId } }),
      ])
      // Pick the matching product's current stock from the movements balanceAfter if possible
      if (movRes.length > 0) {
        setStockNow(movRes[0].balanceAfter)
      } else if (stockRes && Array.isArray(stockRes as unknown)) {
        // stockRes shape from /api/stock/balance is { productId, quantity }[]
        const arr = stockRes as unknown as Array<{ productId: string; quantity: number }>
        const found = arr.find((it) => it.productId === productId)
        setStockNow(found?.quantity ?? 0)
      } else {
        setStockNow(0)
      }
      setMovements(movRes)
    } catch {
      // toast handled
    } finally {
      setLoadingMov(false)
    }
  }

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-3" />
        <h3 className="text-lg font-semibold">Access restricted</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You don't have permission to view the product ledger.
        </p>
      </div>
    )
  }

  const totalIn = movements.reduce((acc, m) => acc + m.quantityIn, 0)
  const totalOut = movements.reduce((acc, m) => acc + m.quantityOut, 0)
  const lastMov = movements[0]?.createdAt

  const selectedProduct = products.find((p) => p.id === selectedId)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <BookText className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold tracking-tight">Product Ledger</h2>
      </div>

      <div className="grid lg:grid-cols-[320px_1fr] gap-4">
        {/* Product picker */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="h-4 w-4" /> Pick Product
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name / SKU"
                className="pl-9"
              />
            </div>
            {loading ? (
              <div className="space-y-1">
                {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-9 rounded" />)}
              </div>
            ) : (
              <div className="space-y-1 max-h-[60vh] overflow-y-auto custom-scroll">
                {filtered.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => loadMovements(p.id)}
                    className={`
                      w-full text-left rounded-md px-3 py-2 text-sm transition-colors
                      ${selectedId === p.id ? 'bg-primary/15 text-primary' : 'hover:bg-accent/60'}
                    `}
                  >
                    <div className="font-medium line-clamp-1">{p.name}</div>
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span className="font-mono">{p.sku}</span>
                      <span>Stock: {p.currentStock}</span>
                    </div>
                  </button>
                ))}
                {filtered.length === 0 && (
                  <div className="text-center py-6 text-xs text-muted-foreground">
                    No products found.
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Ledger */}
        <div className="space-y-4">
          {/* Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <SummaryCard
              icon={<Package className="h-4 w-4" />}
              label="Current stock"
              value={stockNow !== null ? formatNumber(stockNow) : '—'}
              color="text-violet-500"
            />
            <SummaryCard
              icon={<TrendingUp className="h-4 w-4" />}
              label="Total in"
              value={formatNumber(totalIn)}
              color="text-emerald-500"
            />
            <SummaryCard
              icon={<TrendingDown className="h-4 w-4" />}
              label="Total out"
              value={formatNumber(totalOut)}
              color="text-rose-500"
            />
            <SummaryCard
              icon={<Calendar className="h-4 w-4" />}
              label="Last movement"
              value={lastMov ? formatDateTime(lastMov) : '—'}
              color="text-muted-foreground"
            />
          </div>

          {/* Ledger table */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                {selectedProduct ? selectedProduct.name : 'Select a product'}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {!selectedId ? (
                <div className="text-center py-12 text-sm text-muted-foreground">
                  Pick a product on the left to view its running balance ledger.
                </div>
              ) : loadingMov ? (
                <div className="space-y-1 p-4">
                  {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-10 rounded" />)}
                </div>
              ) : movements.length === 0 ? (
                <div className="text-center py-12 text-sm text-muted-foreground">
                  No movements recorded.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">In</TableHead>
                      <TableHead className="text-right">Out</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead className="hidden md:table-cell">Reference</TableHead>
                      <TableHead className="hidden md:table-cell">By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movements.map((m, i) => (
                      <motion.tr
                        key={m.id}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: Math.min(i * 0.01, 0.2) }}
                      >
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
                        <TableCell className="text-right font-medium text-xs">{m.balanceAfter}</TableCell>
                        <TableCell className="hidden md:table-cell text-xs font-mono">{m.referenceNumber || '-'}</TableCell>
                        <TableCell className="hidden md:table-cell text-xs">{m.recordedByName || '-'}</TableCell>
                      </motion.tr>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function SummaryCard({ icon, label, value, color }: {
  icon: React.ReactNode
  label: string
  value: string
  color: string
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className={`flex items-center gap-2 ${color} mb-1`}>{icon}<span className="text-[10px] uppercase tracking-wider">{label}</span></div>
        <div className="text-lg font-bold truncate">{value}</div>
      </CardContent>
    </Card>
  )
}
