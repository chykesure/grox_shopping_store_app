// GET /api/reports/top-products — top products by quantity sold.
// Supports ?startDate, ?endDate, ?limit=10 (default 10), ?debug=true.
// Aggregates from Sale.items (parse JSON) grouped by productId.
//
// ⚠️ IMPORTANT — legacy MongoDB data has TWO quirks:
//   1. DOUBLE-ENCODED JSON: Sale.items is stored as a JSON string that,
//      when parsed, yields an ARRAY OF STRINGS — each string is itself a
//      JSON-encoded object. We must parse each element again:
//        ["{\"productId\":\"...\",\"quantity\":1,...}", "{...}"]
//      → JSON.parse(items) → array of strings → JSON.parse(each string) → objects
//
//   2. NESTED $oid: Each item's productId may be a plain string OR a
//      MongoDB BSON relic like `{ "$oid": "..." }`. We normalize to a plain
//      string before passing to Prisma's `where: { id: { in: [...] } }`.
//
// PERMISSIVE status filter: only EXCLUDE sales that are explicitly CANCELLED /
// FULLY_REFUNDED / VOID / REFUNDED. NULL status (legacy MongoDB sales that
// didn't store a status field) is INCLUDED so we don't drop historical data.
//
// SORTED BY TOTAL QUANTITY SOLD (descending) — "most-sold items", not revenue.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toDate, dateRange, toInt } from '@/lib/api'
import type { SaleItem } from '@/lib/types'

// Normalize a productId that may be a plain string OR a MongoDB BSON relic
// like `{ "$oid": "..." }`. Returns a plain string, or '' if unrecoverable.
function normalizeProductId(raw: unknown): string {
  if (typeof raw === 'string') return raw
  if (typeof raw === 'number') return String(raw)
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    if (typeof obj.$oid === 'string') return obj.$oid
    if (typeof obj.oid === 'string') return obj.oid
    if (typeof obj._str === 'string') return obj._str
    if (typeof obj.id === 'string') return obj.id
  }
  return ''
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_TOP_PRODUCTS)
    const { searchParams } = new URL(req.url)
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))
    const limit = Math.min(100, Math.max(1, toInt(searchParams.get('limit'), 10)))
    const debug = searchParams.get('debug') === 'true'

    const where: Record<string, unknown> = {}
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    const sales = await db.sale.findMany({
      where,
      select: { items: true, status: true, createdAt: true },
    })

    // Debug stats — only computed if ?debug=true so we don't waste cycles
    // in the normal path. Helps diagnose "no data" issues when you hit the
    // endpoint directly in the browser.
    const debugStats = debug ? {
      totalSalesInDateRange: sales.length,
      statusBreakdown: sales.reduce((acc: Record<string, number>, s) => {
        const k = (s.status || '(NULL)') as string
        acc[k] = (acc[k] || 0) + 1
        return acc
      }, {}),
      sampleSaleItems: sales.slice(0, 3).map((s) => ({
        status: s.status,
        itemsSample: s.items.slice(0, 200),
      })),
    } : null

    // 1) Walk every sale, parse items, NORMALIZE each productId to a plain
    //    string (extract $oid when nested), collect them all.
    const productIdSet = new Set<string>()
    const perSaleItems: Array<{ items: Array<{ productId: string; productName?: string; sku?: string; quantity: number; price: number; subtotal: number; type: 'RETAIL' | 'WHOLESALE' }> }> = []
    for (const s of sales) {
      // PERMISSIVE status filter — only skip sales that are EXPLICITLY
      // cancelled/refunded/void. NULL status (legacy MongoDB sales that
      // didn't store a status field) is INCLUDED so we don't drop all
      // historical data.
      const status = (s.status || '').toUpperCase()
      if (status === 'CANCELLED' || status === 'FULLY_REFUNDED' || status === 'VOID' || status === 'REFUNDED') {
        perSaleItems.push({ items: [] })
        continue
      }
      let raw: unknown[] = []
      try { raw = JSON.parse(s.items) as unknown[] } catch { raw = [] }
      const items: Array<{ productId: string; productName?: string; sku?: string; quantity: number; price: number; subtotal: number; type: 'RETAIL' | 'WHOLESALE' }> = []
      for (const it of raw) {
        // Handle DOUBLE-ENCODED JSON — legacy MongoDB sales stored items as
        // an array of STRINGS, where each string is itself a JSON object:
        //   ["{\"productId\":\"...\",\"quantity\":1,...}", "{...}"]
        // We need to parse each string element again to get the actual object.
        let r: Record<string, unknown>
        if (typeof it === 'string') {
          try { r = JSON.parse(it) as Record<string, unknown> } catch { continue }
        } else if (it && typeof it === 'object') {
          r = it as Record<string, unknown>
        } else {
          continue
        }
        const productId = normalizeProductId(r.productId)
        if (!productId) continue // skip items without a recoverable productId
        productIdSet.add(productId)
        // Coerce quantity/subtotal/price to numbers (MongoDB sometimes has them as strings)
        const quantity = typeof r.quantity === 'number' ? r.quantity : Number(r.quantity) || 0
        const price = typeof r.price === 'number' ? r.price : Number(r.price) || 0
        const rawSubtotal = typeof r.subtotal === 'number' ? r.subtotal : Number(r.subtotal) || 0
        const subtotal = rawSubtotal > 0 ? rawSubtotal : price * quantity
        items.push({
          productId,
          productName: typeof r.productName === 'string' ? r.productName : undefined,
          sku: typeof r.sku === 'string' ? r.sku : undefined,
          quantity,
          price,
          subtotal,
          type: r.type === 'WHOLESALE' || r.type === 'RETAIL' ? r.type : 'RETAIL',
        })
      }
      perSaleItems.push({ items })
    }

    // 2) Fetch all referenced products in one shot — productIds are now all
    //    plain strings, so Prisma's `in` clause won't throw.
    const productIds = Array.from(productIdSet)
    const products = productIds.length > 0
      ? await db.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true, sku: true },
      })
      : []
    const productMap = new Map(products.map((p) => [p.id, p]))

    // Helper: return a non-empty product name, preferring stored value,
    // falling back to the canonical Product.name, then a placeholder.
    const resolveName = (it: { productId: string; productName?: string }): string => {
      if (it.productName && it.productName.trim()) return it.productName.trim()
      const p = productMap.get(it.productId)
      return p?.name || '(unknown product)'
    }

    // 3) Aggregate using the resolved name.
    const agg = new Map<string, { productId: string; productName: string; totalQuantity: number; totalRevenue: number; transactionCount: number }>()

    for (const { items } of perSaleItems) {
      const seenInThisSale = new Set<string>()
      for (const it of items) {
        const productName = resolveName(it)
        const existing = agg.get(it.productId) || {
          productId: it.productId,
          productName,
          totalQuantity: 0,
          totalRevenue: 0,
          transactionCount: 0,
        }
        // If the existing entry still has placeholder name but we just
        // resolved a real one, upgrade it.
        if (existing.productName === '(unknown product)' && productName !== '(unknown product)') {
          existing.productName = productName
        }
        existing.totalQuantity += it.quantity
        existing.totalRevenue += it.subtotal
        if (!seenInThisSale.has(it.productId)) {
          existing.transactionCount += 1
          seenInThisSale.add(it.productId)
        }
        agg.set(it.productId, existing)
      }
    }

    // Sort by TOTAL QUANTITY SOLD (descending) — this is "Top Products"
    // in the sense of "most-sold items", not "highest-revenue items".
    const sorted = Array.from(agg.values())
      .sort((a, b) => b.totalQuantity - a.totalQuantity)
      .slice(0, limit)

    // When ?debug=true, return diagnostic info alongside the data so you can
    // hit /api/reports/top-products?debug=true in the browser and see exactly
    // what's happening if the page shows "No products to show."
    if (debug) {
      return ok({
        debug: debugStats,
        salesProcessed: perSaleItems.filter((p) => p.items.length > 0).length,
        uniqueProductsAggregated: agg.size,
        productIdsCollected: productIds.length,
        productsFoundInDb: products.length,
        topProducts: sorted,
      })
    }

    return ok(sorted)
  } catch (e) {
    return mapErr(e)
  }
}