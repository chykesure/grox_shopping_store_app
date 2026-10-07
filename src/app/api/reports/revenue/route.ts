// GET /api/reports/revenue — revenue report.
// Supports ?startDate, ?endDate.
// Returns:
//   metrics: [{ metric, value }] for totalSales, totalCost, totalReturns, netSales, grossProfit
//   daily:   [{ date, sales, returns, profit }]
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toDate, dateRange, toYMD } from '@/lib/api'
import type { SaleItem } from '@/lib/types'

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_REVENUE)
    const { searchParams } = new URL(req.url)
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))

    const where: Record<string, unknown> = {}
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    // Parallel fetch sales + returns + product cost prices
    // Note: no take limit — we need ALL sales for accurate totals & daily breakdown
    const [sales, returns, products] = await Promise.all([
      db.sale.findMany({
        where,
        select: { id: true, items: true, total: true, status: true, createdAt: true },
      }),
      db.salesReturn.findMany({
        where: dr ? { createdAt: dr } : undefined,
        select: { totalRefund: true, createdAt: true },
      }),
      db.product.findMany({ select: { id: true, costPrice: true } }),
    ])
    const costMap = new Map(products.map((p) => [p.id, p.costPrice]))

    let totalSales = 0
    let totalCost = 0

    // daily breakdown keyed by YYYY-MM-DD
    const dailyMap = new Map<string, { sales: number; returns: number; profit: number }>()

    for (const s of sales) {
      // Only count COMPLETED or PARTIALLY_RETURNED toward revenue.
      // Case-insensitive — legacy MongoDB sales used "completed" (lowercase).
      const status = (s.status || '').toUpperCase()
      if (status !== 'COMPLETED' && status !== 'PARTIALLY_RETURNED') continue

      totalSales += s.total

      // Compute COGS for this sale
      let items: SaleItem[] = []
      try { items = JSON.parse(s.items) as SaleItem[] } catch { items = [] }
      let cogs = 0
      for (const it of items) {
        const cp = costMap.get(it.productId) ?? 0
        cogs += cp * it.quantity
      }
      totalCost += cogs

      const day = toYMD(new Date(s.createdAt))
      const bucket = dailyMap.get(day) || { sales: 0, returns: 0, profit: 0 }
      bucket.sales += s.total
      bucket.profit += s.total - cogs
      dailyMap.set(day, bucket)
    }

    let totalReturns = 0
    for (const r of returns) {
      totalReturns += r.totalRefund
      const day = toYMD(new Date(r.createdAt))
      const bucket = dailyMap.get(day) || { sales: 0, returns: 0, profit: 0 }
      bucket.returns += r.totalRefund
      bucket.profit -= r.totalRefund
      dailyMap.set(day, bucket)
    }

    const netSales = totalSales - totalReturns
    const grossProfit = netSales - totalCost

    const metrics = [
      { metric: 'totalSales', value: totalSales },
      { metric: 'totalCost', value: totalCost },
      { metric: 'totalReturns', value: totalReturns },
      { metric: 'netSales', value: netSales },
      { metric: 'grossProfit', value: grossProfit },
    ]

    const daily = Array.from(dailyMap.entries())
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => (a.date < b.date ? -1 : 1))

    return ok({ metrics, daily })
  } catch (e) {
    return mapErr(e)
  }
}