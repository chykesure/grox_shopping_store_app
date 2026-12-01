// GET  /api/stock  — list all stock with product info. ?lowStock=true returns low only.
// POST /api/stock  — bulk stock-in. Body: { items: [...], referenceNumber, note? }
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import type { Prisma } from '@prisma/client'
import { ok, mapErr, toNumber, toInt } from '@/lib/api'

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
  createdAt: Date
  updatedAt: Date
}

interface ProductMini {
  id: string
  minQty: number
  maxQty: number
  isActive: boolean
  categoryId: string | null
}

function serialize(
  s: StockRow,
  p: ProductMini | undefined,
  categoryName: string | null,
) {
  return {
    id: s.id,
    productId: s.productId,
    productName: s.productName,
    sku: s.sku,
    supplierId: s.supplierId,
    quantity: s.quantity,
    stockBalance: s.stockBalance,
    costPrice: s.costPrice,
    sellingPrice: s.sellingPrice,
    wholesalePrice: s.wholesalePrice,
    location: s.location,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
    minQty: p?.minQty ?? 0,
    maxQty: p?.maxQty ?? 0,
    isActive: p?.isActive ?? true,
    categoryId: p?.categoryId ?? null,
    // Include the resolved category NAME directly so the frontend doesn't
    // have to do a second lookup (which fails when categoryId is a stale
    // MongoDB ObjectId that doesn't link to a SQLite Category row).
    categoryName: categoryName || null,
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.INVENTORY_VIEW)
    const { searchParams } = new URL(req.url)
    const lowStockOnly = searchParams.get('lowStock') === 'true'

    // The schema has no Prisma relation between Stock and Product — just a productId FK.
    // Fetch stocks + products + categories in parallel, then join in JS.
    const [stocks, products, categories] = await Promise.all([
      db.stock.findMany({ orderBy: { productName: 'asc' } }),
      db.product.findMany({
        select: { id: true, minQty: true, maxQty: true, isActive: true, categoryId: true },
      }),
      db.category.findMany({ select: { id: true, name: true } }),
    ])
    const productMap = new Map(products.map((p) => [p.id, p]))
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]))

    let rows = stocks.map((s) => {
      const p = productMap.get(s.productId)
      // Resolve the category name server-side — return null if the link is
      // broken (e.g. legacy MongoDB ObjectId that doesn't match any cuid).
      const categoryName = p?.categoryId ? (categoryMap.get(p.categoryId) ?? null) : null
      return serialize(s as unknown as StockRow, p, categoryName)
    })
    if (lowStockOnly) {
      rows = rows.filter((r) => r.quantity <= r.minQty)
    }
    return ok(rows)
  } catch (e) {
    return mapErr(e)
  }
}

// (the POST handler is unchanged — leave it as it was)

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.INVENTORY_STOCK_IN)
    const body = await req.json().catch(() => ({}))
    const rawItems = Array.isArray(body.items) ? body.items : []
    if (rawItems.length === 0) return ok({ updated: [], message: 'No items supplied' })

    const referenceNumber = (body.referenceNumber as string | undefined)?.trim() || `STK-IN-${Date.now().toString(36).toUpperCase()}`
    const note = (body.note as string | undefined)?.trim() || null

    // Pre-fetch products so we have name/sku for stock + ledger rows
    const productIds = Array.from(new Set(rawItems.map((i: { productId?: string }) => i.productId).filter(Boolean))) as string[]
    const products = await db.product.findMany({ where: { id: { in: productIds } } })
    const productMap = new Map(products.map((p) => [p.id, p]))

    // ================================================================
    // BIG STOCK-IN FIX (same pattern as the big-cart checkout fix).
    // Stock-in used to fail once a receipt grew past a few dozen lines:
    // the old loop issued ~4 queries PER LINE (stock read + stock write +
    // ledger insert + product price sync) inside a transaction that Prisma
    // aborts after 5 SECONDS by default (error P2028 "Transaction API timed
    // out") — and the UI swallowed the error, so a large stock-in silently
    // never saved. Fixed by:
    //   1) explicit transaction options: timeout 120s, maxWait 15s
    //   2) ONE createMany for ALL ledger audit rows (was 1 insert per line)
    //   3) ONE stock write per distinct product (duplicate lines are summed)
    //   4) ONE catalogue price sync per distinct product, skipped when the
    //      prices did not change
    // => receipts of 1000+ items complete in a couple of seconds.
    // Business rules unchanged: quantities must be positive, per-line audit
    // rows with running balances are kept, everything commits atomically.
    // ================================================================
    type StockInLine = {
      productId?: string
      quantity?: unknown
      costPrice?: unknown
      sellingPrice?: unknown
      wholesalePrice?: unknown
      supplierId?: string
    }

    // Pass 1 — validate every line and aggregate quantities per product.
    // Duplicate lines of the same product are summed; the LAST line's prices
    // win (identical outcome to the old sequential per-line updates).
    type StockInAgg = {
      product: (typeof products)[number]
      quantity: number
      costPrice: number
      sellingPrice: number
      wholesalePrice: number
      supplierId: string | null
    }
    const byProduct = new Map<string, StockInAgg>()
    for (const raw of rawItems as StockInLine[]) {
      const product = productMap.get(raw.productId || '')
      if (!product) continue
      const quantity = toInt(raw.quantity)
      if (quantity <= 0) continue
      const prev = byProduct.get(product.id)
      byProduct.set(product.id, {
        product,
        quantity: (prev?.quantity ?? 0) + quantity,
        costPrice: toNumber(raw.costPrice),
        sellingPrice: toNumber(raw.sellingPrice),
        wholesalePrice: toNumber(raw.wholesalePrice),
        supplierId: (raw.supplierId as string | undefined) || prev?.supplierId || null,
      })
    }
    if (byProduct.size === 0) return ok({ updated: [], message: 'No valid items supplied' })

    const result = await db.$transaction(async (tx) => {
      // ONE read for every current stock balance (was 1 query per line)
      const existingStocks = await tx.stock.findMany({
        where: { productId: { in: Array.from(byProduct.keys()) } },
      })
      const currentQty = new Map(existingStocks.map((s) => [s.productId, s.quantity]))

      // Pass 2 — per-line audit rows with correct running balances.
      // The ledger is append-only history: every incoming line keeps its own
      // row (per-line quantity), exactly like the old sequential loop wrote.
      const ledgerRows: Prisma.LedgerEntryCreateManyInput[] = []
      const finalQty = new Map<string, number>()
      for (const raw of rawItems as StockInLine[]) {
        const product = productMap.get(raw.productId || '')
        if (!product) continue
        const quantity = toInt(raw.quantity)
        if (quantity <= 0) continue
        const balance = (currentQty.get(product.id) ?? 0) + quantity
        currentQty.set(product.id, balance)
        finalQty.set(product.id, balance)
        ledgerRows.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          supplierId: (raw.supplierId as string | undefined) || null,
          type: 'STOCK_IN',
          quantityIn: quantity,
          quantityOut: 0,
          balanceAfter: balance,
          costPrice: toNumber(raw.costPrice),
          sellingPrice: toNumber(raw.sellingPrice),
          referenceType: 'stock-in',
          referenceNumber,
          note,
          recordedBy: user.id,
          recordedByName: user.username,
        })
      }

      // Pass 3 — ONE stock write per distinct product.
      for (const [productId, agg] of byProduct) {
        const newQty = finalQty.get(productId) ?? agg.quantity
        const existing = existingStocks.find((s) => s.productId === productId)
        const stockData = {
          productName: agg.product.name,
          sku: agg.product.sku,
          quantity: newQty,
          stockBalance: newQty,
          costPrice: agg.costPrice,
          sellingPrice: agg.sellingPrice,
          wholesalePrice: agg.wholesalePrice,
          supplierId: agg.supplierId ?? existing?.supplierId ?? null,
        }
        if (existing) {
          await tx.stock.update({ where: { productId }, data: stockData })
        } else {
          await tx.stock.create({ data: { productId, ...stockData } })
        }
      }

      // Pass 4 — ALL ledger rows in ONE batch insert.
      if (ledgerRows.length > 0) {
        await tx.ledgerEntry.createMany({ data: ledgerRows })
      }

      // Pass 5 — sync catalogue prices once per distinct product (only when
      // the incoming prices actually differ — saves a round trip each).
      const updated: Array<{ productId: string; quantity: number; costPrice: number; sellingPrice: number; wholesalePrice: number }> = []
      for (const [productId, agg] of byProduct) {
        const p = agg.product
        if (p.costPrice !== agg.costPrice || p.sellingPrice !== agg.sellingPrice || p.wholesalePrice !== agg.wholesalePrice) {
          await tx.product.update({
            where: { id: productId },
            data: { costPrice: agg.costPrice, sellingPrice: agg.sellingPrice, wholesalePrice: agg.wholesalePrice },
          })
        }
        updated.push({
          productId,
          quantity: finalQty.get(productId) ?? agg.quantity,
          costPrice: agg.costPrice,
          sellingPrice: agg.sellingPrice,
          wholesalePrice: agg.wholesalePrice,
        })
      }

      return updated
    }, { timeout: 120_000, maxWait: 15_000 })

    return ok({ updated: result, referenceNumber })
  } catch (e) {
    return mapErr(e)
  }
}
