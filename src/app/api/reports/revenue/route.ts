// GET /api/reports/revenue — revenue analytics with returns
// Returns metrics (including returns), daily breakdown, and summary
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toDate, dateRange } from '@/lib/api'

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  try {
    return await fn()
  } catch (e: any) {
    if (retries > 0 && (e?.message?.includes('EMAXCONNSESSION') || e?.message?.includes('Timed out') || e?.message?.includes('Connection'))) {
      await new Promise(r => setTimeout(r, 500))
      return withRetry(fn, retries - 1)
    }
    throw e
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_REVENUE)
    const { searchParams } = new URL(req.url)
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))

    const saleWhere: Record<string, unknown> = {}
    const dr = dateRange(start, end)
    if (dr) saleWhere.createdAt = dr

    const returnWhere: Record<string, unknown> = {}
    if (dr) returnWhere.createdAt = dr

    // Run all aggregates in parallel
    const [salesAgg, returnsAgg, salesForDaily, returnsForDaily, allSalesForCost] = await Promise.all([
      // Total sales (gross)
      withRetry(() => db.sale.aggregate({
        where: saleWhere,
        _sum: { total: true, subtotal: true, discount: true },
        _count: { _all: true },
      })),

      // Total returns
      withRetry(() => db.salesReturn.aggregate({
        where: returnWhere,
        _sum: { totalRefund: true },
        _count: { _all: true },
      })),

      // Daily sales for chart
      withRetry(() => db.sale.findMany({
        where: saleWhere,
        select: { total: true, status: true, createdAt: true, items: true },
        orderBy: { createdAt: 'asc' },
        take: 50000,
      })),

      // Daily returns for chart
      withRetry(() => db.salesReturn.findMany({
        where: returnWhere,
        select: { totalRefund: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      })),

      // All sales for cost/profit calculation
      withRetry(() => db.sale.findMany({
        where: saleWhere,
        select: { items: true, total: true, status: true },
        take: 50000,
      })),
    ])

    // Load products for cost calculation
    const products = await withRetry(() =>
      db.product.findMany({ select: { id: true, name: true, costPrice: true, sellingPrice: true } })
    )
    const productMap = new Map(products.map(p => [p.id, p]))

    // Calculate metrics
    const grossSales = salesAgg._sum.total || 0
    const totalReturns = returnsAgg._sum.totalRefund || 0
    const netSales = grossSales - totalReturns
    const totalDiscount = salesAgg._sum.discount || 0
    const totalTransactions = salesAgg._count._all || 0
    const totalReturnsCount = returnsAgg._count._all || 0

    // Calculate cost and profit
    let totalCost = 0
    for (const s of allSalesForCost) {
      if (s.status !== 'COMPLETED' && s.status !== 'PARTIALLY_RETURNED') continue
      try {
        const parsed = JSON.parse(s.items)
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const it = typeof item === 'string' ? (() => { try { return JSON.parse(item) } catch { return null } })() : item
            if (!it) continue
            const p = productMap.get(it.productId)
            if (p) totalCost += (it.quantity || 0) * (p.costPrice || 0)
          }
        }
      } catch {}
    }

    const grossProfit = netSales - totalCost
    const profitMargin = netSales > 0 ? (grossProfit / netSales) * 100 : 0

    // Build daily breakdown (sales + returns + profit per day)
    const dailyMap = new Map<string, { sales: number; returns: number; cost: number; profit: number }>()

    // Helper: date key as YYYY-MM-DD
    const dateKey = (d: Date) => {
      const dt = new Date(d)
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
    }

    // Initialize daily map with sales
    for (const s of salesForDaily) {
      if (s.status !== 'COMPLETED' && s.status !== 'PARTIALLY_RETURNED') continue
      const key = dateKey(s.createdAt)
      const existing = dailyMap.get(key) || { sales: 0, returns: 0, cost: 0, profit: 0 }
      existing.sales += s.total || 0

      // Calculate cost for this sale
      try {
        const parsed = JSON.parse(s.items)
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const it = typeof item === 'string' ? (() => { try { return JSON.parse(item) } catch { return null } })() : item
            if (!it) continue
            const p = productMap.get(it.productId)
            if (p) existing.cost += (it.quantity || 0) * (p.costPrice || 0)
          }
        }
      } catch {}

      existing.profit = existing.sales - existing.cost - existing.returns
      dailyMap.set(key, existing)
    }

    // Add returns to daily map
    for (const r of returnsForDaily) {
      const key = dateKey(r.createdAt)
      const existing = dailyMap.get(key) || { sales: 0, returns: 0, cost: 0, profit: 0 }
      existing.returns += r.totalRefund || 0
      existing.profit = existing.sales - existing.cost - existing.returns
      dailyMap.set(key, existing)
    }

    // Convert to sorted array
    const daily = Array.from(dailyMap.entries())
      .map(([date, v]) => ({ date, sales: v.sales, returns: v.returns, profit: v.profit }))
      .sort((a, b) => a.date.localeCompare(b.date))

    // Build metrics array (for the frontend metricMap)
    const metrics = [
      { metric: 'totalSales', value: grossSales },
      { metric: 'totalReturns', value: totalReturns },
      { metric: 'netSales', value: netSales },
      { metric: 'totalDiscount', value: totalDiscount },
      { metric: 'totalTransactions', value: totalTransactions },
      { metric: 'totalReturnsCount', value: totalReturnsCount },
      { metric: 'totalCost', value: totalCost },
      { metric: 'grossProfit', value: grossProfit },
      { metric: 'profitMargin', value: profitMargin },
    ]

    return ok({ metrics, daily })
  } catch (e) {
    return mapErr(e)
  }
}