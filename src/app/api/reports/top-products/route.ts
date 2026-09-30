// GET /api/reports/top-products — top products by revenue.
// Supports ?startDate, ?endDate, ?limit=10 (default 10).
// Aggregates from Sale.items (parse JSON) grouped by productId.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toDate, dateRange, toInt } from '@/lib/api'
import type { SaleItem } from '@/lib/types'

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_TOP_PRODUCTS)
    const { searchParams } = new URL(req.url)
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))
    const limit = Math.min(100, Math.max(1, toInt(searchParams.get('limit'), 10)))

    const where: Record<string, unknown> = {}
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    const sales = await db.sale.findMany({
      where,
      select: { items: true, status: true },
    })

    const agg = new Map<string, { productId: string; productName: string; totalQuantity: number; totalRevenue: number; transactionCount: number }>()

    for (const s of sales) {
      // Only count COMPLETED or PARTIALLY_RETURNED sales (not fully refunded)
      if (s.status !== 'COMPLETED' && s.status !== 'PARTIALLY_RETURNED') continue

      let items: SaleItem[] = []
      try { items = JSON.parse(s.items) as SaleItem[] } catch { continue }
      const seenInThisSale = new Set<string>()
      for (const it of items) {
        const existing = agg.get(it.productId) || {
          productId: it.productId,
          productName: it.productName,
          totalQuantity: 0,
          totalRevenue: 0,
          transactionCount: 0,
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

    const sorted = Array.from(agg.values()).sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, limit)
    return ok(sorted)
  } catch (e) {
    return mapErr(e)
  }
}
