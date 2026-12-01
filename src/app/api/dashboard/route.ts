// GET /api/dashboard — KPI cards, sales trend, top products/categories, recent sales.
//
// Query params (all optional):
//   range        = today | 7d | 30d | month | custom | all   (default: 30d)
//   startDate    = YYYY-MM-DD  (used when range=custom; inclusive)
//   endDate      = YYYY-MM-DD  (used when range=custom; inclusive, end-of-day)
//   paymentMode  = CASH | BANK_TRANSFER | POS | MOBILE_MONEY | CREDIT | CARD | STORE_CREDIT | ALL
//
// All date-sensitive metrics (totalSales, transactions, avgOrder, returns,
// salesTrend, topProducts, topCategories, recentSales) are filtered by the
// resolved date range AND by paymentMode (when not "ALL").
//
// Trend bucketing is dynamic:
//   - range <= 60 days  -> daily buckets
//   - range <= 180 days -> weekly buckets
//   - else              -> monthly buckets
//
// Returns the resolved range so the frontend can display "Oct 1 – Oct 31, 2026".
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toYMD, toDate } from '@/lib/api'
import type { SaleItem } from '@/lib/types'

type RangeKey = 'today' | '7d' | '30d' | 'month' | 'custom' | 'all'

interface ResolvedRange {
  start: Date
  end: Date
  bucket: 'day' | 'week' | 'month'
  label: string
}

function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
function endOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(23, 59, 59, 999)
  return x
}

function resolveRange(range: RangeKey, startDate?: string, endDate?: string): ResolvedRange {
  const now = new Date()
  let start: Date
  let end: Date = endOfDay(now)

  switch (range) {
    case 'today':
      start = startOfDay(now)
      break
    case '7d':
      start = startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000))
      break
    case '30d':
      start = startOfDay(new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000))
      break
    case 'month': {
      start = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1))
      end = endOfDay(now)
      break
    }
    case 'custom': {
      const s = toDate(startDate)
      const e = toDate(endDate)
      if (!s || !e) {
        start = startOfDay(new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000))
      } else {
        start = startOfDay(s)
        end = endOfDay(e)
        if (start > end) {
          const tmp = start; start = end; end = tmp
        }
      }
      break
    }
    case 'all':
    default: {
      start = new Date(2000, 0, 1)
      break
    }
  }

  const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)))
  let bucket: 'day' | 'week' | 'month' = 'day'
  if (days > 180) bucket = 'month'
  else if (days > 60) bucket = 'week'

  const fmt = (d: Date) =>
    d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
  const label = `${fmt(start)} – ${fmt(end)}`

  return { start, end, bucket, label }
}

function bucketKey(d: Date, bucket: 'day' | 'week' | 'month'): string {
  if (bucket === 'month') {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }
  if (bucket === 'week') {
    const x = new Date(d)
    const day = (x.getDay() + 6) % 7 // 0 = Monday
    x.setDate(x.getDate() - day)
    x.setHours(0, 0, 0, 0)
    return toYMD(x)
  }
  return toYMD(d)
}

function bucketLabel(key: string, bucket: 'day' | 'week' | 'month'): string {
  if (bucket === 'month') {
    const [y, m] = key.split('-')
    const date = new Date(Number(y), Number(m) - 1, 1)
    return date.toLocaleDateString('en-NG', { month: 'short', year: '2-digit' })
  }
  const d = new Date(key + 'T00:00:00')
  return d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })
}

function bucketKeys(start: Date, end: Date, bucket: 'day' | 'week' | 'month'): string[] {
  const keys: string[] = []
  const cur = new Date(start)
  cur.setHours(0, 0, 0, 0)
  if (bucket === 'month') {
    cur.setDate(1)
    while (cur <= end) {
      keys.push(bucketKey(cur, 'month'))
      cur.setMonth(cur.getMonth() + 1)
    }
  } else if (bucket === 'week') {
    const day = (cur.getDay() + 6) % 7
    cur.setDate(cur.getDate() - day)
    while (cur <= end) {
      keys.push(bucketKey(cur, 'week'))
      cur.setDate(cur.getDate() + 7)
    }
  } else {
    while (cur <= end) {
      keys.push(bucketKey(cur, 'day'))
      cur.setDate(cur.getDate() + 1)
    }
  }
  return keys
}

export async function GET(req: NextRequest) {
  try {
    // Dashboard Access is a grantable permission — the dashboard exposes stock
    // value, outstanding credit and revenue figures, so roles without
    // "Dashboard Access" (Roles & Permissions) are rejected here.
    await requirePermission(PERMISSIONS.DASHBOARD_VIEW)

    const { searchParams } = new URL(req.url)
    const range = (searchParams.get('range') as RangeKey) || '30d'
    const startDateParam = searchParams.get('startDate') || undefined
    const endDateParam = searchParams.get('endDate') || undefined
    const paymentModeParam = searchParams.get('paymentMode') || 'ALL'
    const paymentMode = paymentModeParam === 'ALL' ? undefined : paymentModeParam

    const { start, end, bucket, label } = resolveRange(range, startDateParam, endDateParam)

    const salesWhere = {
      createdAt: { gte: start, lte: end },
      ...(paymentMode ? { paymentMode } : {}),
    }

    const [salesRows, transactionsCount, returnsRows, lowStockRows, stocks, customersCount, customersOutstanding] = await Promise.all([
      db.sale.findMany({
        where: salesWhere,
        select: { total: true, status: true, paymentMode: true },
      }),
      db.sale.count({ where: salesWhere }),
      db.salesReturn.findMany({
        where: { createdAt: { gte: start, lte: end } },
        select: { totalRefund: true },
      }),
      db.stock.findMany({ select: { productId: true, quantity: true, costPrice: true, sellingPrice: true } }),
      db.stock.findMany({ select: { quantity: true, costPrice: true, sellingPrice: true } }),
      db.customer.count({ where: { isActive: true } }),
      db.customer.aggregate({ _sum: { currentBalance: true } }),
    ])

    const periodSales = salesRows
      .filter((s) => s.status === 'COMPLETED' || s.status === 'PARTIALLY_RETURNED')
      .reduce((acc, s) => acc + s.total, 0)
    const avgOrder = transactionsCount > 0 ? periodSales / transactionsCount : 0
    const returnsCount = returnsRows.length
    const returnsTotal = returnsRows.reduce((acc, r) => acc + r.totalRefund, 0)

    // Low stock + total stock value (NOT date-filtered)
    const products = await db.product.findMany({ select: { id: true, minQty: true } })
    const productMap = new Map(products.map((p) => [p.id, p]))
    let lowStockCount = 0
    let totalStockValue = 0
    for (const s of lowStockRows) {
      const min = productMap.get(s.productId)?.minQty ?? 0
      if (s.quantity <= min) lowStockCount += 1
      totalStockValue += s.quantity * s.costPrice
    }
    let totalRetailValue = 0
    for (const s of stocks) totalRetailValue += s.quantity * s.sellingPrice

    // Sales trend (filtered)
    const trendSales = await db.sale.findMany({
      where: salesWhere,
      select: { total: true, status: true, createdAt: true },
    })
    const allKeys = bucketKeys(start, end, bucket)
    const trendMap = new Map<string, { total: number; count: number }>(
      allKeys.map((k) => [k, { total: 0, count: 0 }]),
    )
    for (const s of trendSales) {
      if (s.status !== 'COMPLETED' && s.status !== 'PARTIALLY_RETURNED') continue
      const k = bucketKey(new Date(s.createdAt), bucket)
      const b = trendMap.get(k) || { total: 0, count: 0 }
      b.total += s.total
      b.count += 1
      trendMap.set(k, b)
    }
    const salesTrend = allKeys.map((k) => ({
      date: k,
      label: bucketLabel(k, bucket),
      total: trendMap.get(k)?.total ?? 0,
      count: trendMap.get(k)?.count ?? 0,
    }))

    // Top products & categories (in the same period)
    const recentSalesForAgg = await db.sale.findMany({
      where: salesWhere,
      select: { items: true, status: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    })

    const productAgg = new Map<string, { productId: string; productName: string; totalRevenue: number; totalQuantity: number }>()
    const allProducts = await db.product.findMany({ select: { id: true, name: true, categoryId: true } })
    const productIdToCategory = new Map(allProducts.map((p) => [p.id, p.categoryId || 'uncategorised']))
    const categoryAgg = new Map<string, { categoryId: string; totalRevenue: number }>()

    // Build a productId -> name map so we can fill in productName when the
    // sale item doesn't have one (legacy MongoDB items only had productId).
    const productIdToName = new Map(allProducts.map((p) => [p.id, p.name]))

    for (const s of recentSalesForAgg) {
      if (s.status !== 'COMPLETED' && s.status !== 'PARTIALLY_RETURNED') continue
      let items: SaleItem[] = []
      try {
        items = JSON.parse(s.items) as SaleItem[]
      } catch {
        continue
      }
      for (const it of items) {
        // Fall back to the product table if the sale item has no productName
        const productName = it.productName || productIdToName.get(it.productId) || 'Unknown Product'
        const existing = productAgg.get(it.productId) || {
          productId: it.productId,
          productName,
          totalRevenue: 0,
          totalQuantity: 0,
        }
        // Also fix productName if it was set from a previous item that had none
        if (!existing.productName) existing.productName = productName
        existing.totalRevenue += it.subtotal
        existing.totalQuantity += it.quantity
        productAgg.set(it.productId, existing)

        const cat = productIdToCategory.get(it.productId) || 'uncategorised'
        const existingCat = categoryAgg.get(cat) || { categoryId: cat, totalRevenue: 0 }
        existingCat.totalRevenue += it.subtotal
        categoryAgg.set(cat, existingCat)
      }
    }

    const topProducts = Array.from(productAgg.values())
      .sort((a, b) => b.totalRevenue - a.totalRevenue)
      .slice(0, 5)

    const categories = await db.category.findMany({ select: { id: true, name: true } })
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]))
    const topCategories = Array.from(categoryAgg.entries())
      .map(([cid, v]) => ({
        categoryId: cid,
        categoryName: categoryMap.get(cid) || 'Uncategorised',
        totalRevenue: v.totalRevenue,
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue)
      .slice(0, 5)

    // Payment mode breakdown
    const paymentBreakdown = new Map<string, number>()
    for (const s of salesRows) {
      if (s.status !== 'COMPLETED' && s.status !== 'PARTIALLY_RETURNED') continue
      paymentBreakdown.set(s.paymentMode, (paymentBreakdown.get(s.paymentMode) || 0) + s.total)
    }
    const paymentBreakdownArr = Array.from(paymentBreakdown.entries())
      .map(([mode, total]) => ({ mode, total }))
      .sort((a, b) => b.total - a.total)

    // Recent sales (latest 5 in the period)
    const recentSales5 = await db.sale.findMany({
      where: salesWhere,
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        invoiceNumber: true,
        total: true,
        paymentMode: true,
        customerName: true,
        cashierName: true,
        status: true,
        createdAt: true,
      },
    })

    return ok({
      range: {
        key: range,
        label,
        bucket,
        start: start.toISOString(),
        end: end.toISOString(),
        paymentMode: paymentModeParam,
      },
      totalSales: periodSales,
      transactions: transactionsCount,
      avgOrder,
      returnsCount,
      returnsTotal,
      lowStockCount,
      totalStockValue,
      totalRetailValue,
      totalCustomers: customersCount,
      totalOutstandingCredit: customersOutstanding._sum.currentBalance || 0,
      salesTrend,
      paymentBreakdown: paymentBreakdownArr,
      topProducts,
      topCategories,
      recentSales: recentSales5.map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        total: s.total,
        paymentMode: s.paymentMode,
        customerName: s.customerName,
        cashierName: s.cashierName,
        status: s.status,
        createdAt: s.createdAt.toISOString(),
      })),
    })
  } catch (e) {
    return mapErr(e)
  }
}