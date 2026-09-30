// GET /api/dashboard — with date range, payment mode filters, custom date range
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { ok, mapErr, toYMD } from '@/lib/api'
import type { SaleItem } from '@/lib/types'

// Case-insensitive status check (handles "completed", "COMPLETED", "Completed")
const isCompleted = (status: string) => {
  const s = (status || '').toUpperCase()
  return s === 'COMPLETED' || s === 'PARTIALLY_RETURNED'
}

export async function GET(req: NextRequest) {
  try {
    await requireUser()

    const { searchParams } = new URL(req.url)
    const range = searchParams.get('range') || 'today'
    const paymentMode = searchParams.get('paymentMode') || 'all'
    const customStartParam = searchParams.get('startDate')
    const customEndParam = searchParams.get('endDate')

    const realNow = new Date()
    let currentStart: Date, periodEnd: Date, prevStart: Date, prevEnd: Date, trendDays: number

    if (customStartParam && customEndParam) {
      currentStart = new Date(customStartParam); currentStart.setHours(0, 0, 0, 0)
      periodEnd = new Date(customEndParam); periodEnd.setHours(23, 59, 59, 999)
      const periodDays = Math.max(1, Math.ceil((periodEnd.getTime() - currentStart.getTime()) / 86400000))
      prevStart = new Date(currentStart); prevStart.setDate(prevStart.getDate() - periodDays)
      prevEnd = new Date(currentStart)
      trendDays = periodDays
    } else {
      switch (range) {
        case '7d':
          currentStart = new Date(realNow); currentStart.setDate(currentStart.getDate() - 7); currentStart.setHours(0,0,0,0)
          periodEnd = realNow
          prevStart = new Date(currentStart); prevStart.setDate(prevStart.getDate() - 7)
          prevEnd = new Date(currentStart); trendDays = 7; break
        case '30d':
          currentStart = new Date(realNow); currentStart.setDate(currentStart.getDate() - 30); currentStart.setHours(0,0,0,0)
          periodEnd = realNow
          prevStart = new Date(currentStart); prevStart.setDate(prevStart.getDate() - 30)
          prevEnd = new Date(currentStart); trendDays = 30; break
        case 'month':
          currentStart = new Date(realNow.getFullYear(), realNow.getMonth(), 1)
          periodEnd = realNow
          prevStart = new Date(realNow.getFullYear(), realNow.getMonth() - 1, 1)
          prevEnd = new Date(realNow.getFullYear(), realNow.getMonth(), 1)
          trendDays = Math.max(1, Math.ceil((realNow.getTime() - currentStart.getTime()) / 86400000)); break
        default:
          currentStart = new Date(realNow); currentStart.setHours(0,0,0,0)
          periodEnd = realNow
          prevStart = new Date(realNow); prevStart.setDate(prevStart.getDate() - 1); prevStart.setHours(0,0,0,0)
          prevEnd = new Date(realNow); prevEnd.setHours(0,0,0,0)
          trendDays = 1; break
      }
    }

    const paymentFilter = paymentMode !== 'all' ? { paymentMode } : {}

    const [currentSalesRows, currentCount, prevSalesRows, prevCount, currentReturns, prevReturns] = await Promise.all([
      db.sale.findMany({ where: { createdAt: { gte: currentStart, lte: periodEnd }, ...paymentFilter }, select: { total: true, status: true } }),
      db.sale.count({ where: { createdAt: { gte: currentStart, lte: periodEnd }, ...paymentFilter } }),
      db.sale.findMany({ where: { createdAt: { gte: prevStart, lte: prevEnd }, ...paymentFilter }, select: { total: true, status: true } }),
      db.sale.count({ where: { createdAt: { gte: prevStart, lte: prevEnd }, ...paymentFilter } }),
      db.salesReturn.count({ where: { createdAt: { gte: currentStart, lte: periodEnd } } }),
      db.salesReturn.count({ where: { createdAt: { gte: prevStart, lte: prevEnd } } }),
    ])

    const currentRevenue = currentSalesRows.filter(s => isCompleted(s.status)).reduce((a, s) => a + s.total, 0)
    const prevRevenue = prevSalesRows.filter(s => isCompleted(s.status)).reduce((a, s) => a + s.total, 0)
    const currentAvgOrder = currentCount > 0 ? currentRevenue / currentCount : 0
    const prevAvgOrder = prevCount > 0 ? prevRevenue / prevCount : 0

    const pctChange = (cur: number, prev: number) => {
      if (prev === 0) return cur > 0 ? 100 : 0
      return Math.round(((cur - prev) / prev) * 100)
    }

    const [lowStockRows, customersCount, customersOutstanding, products, allProducts, categories] = await Promise.all([
      db.stock.findMany({ select: { productId: true, quantity: true, costPrice: true, sellingPrice: true } }),
      db.customer.count({ where: { isActive: true } }),
      db.customer.aggregate({ _sum: { currentBalance: true } }),
      db.product.findMany({ select: { id: true, minQty: true, name: true, sku: true } }),
      db.product.findMany({ select: { id: true, name: true, categoryId: true } }),
      db.category.findMany({ select: { id: true, name: true } }),
    ])

    const productMap = new Map(products.map(p => [p.id, p]))
    let lowStockCount = 0, totalStockValue = 0
    const lowStockItems: any[] = []
    for (const s of lowStockRows) {
      const min = productMap.get(s.productId)?.minQty ?? 0
      const product = productMap.get(s.productId)
      if (s.quantity <= min) {
        lowStockCount++
        if (lowStockItems.length < 10) {
          lowStockItems.push({ productId: s.productId, productName: product?.name || 'Unknown', sku: product?.sku || '', currentStock: s.quantity, minQty: min })
        }
      }
      totalStockValue += s.quantity * s.costPrice
    }

    // Sales trend
    const trendSales = await db.sale.findMany({
      where: { createdAt: { gte: currentStart, lte: periodEnd }, ...paymentFilter },
      select: { total: true, status: true, createdAt: true, paymentMode: true },
    })

    const trendMap = new Map<string, { total: number; count: number }>()
    const numDays = Math.max(trendDays, 1)
    for (let i = 0; i < numDays; i++) {
      const d = new Date(currentStart); d.setDate(d.getDate() + i)
      trendMap.set(toYMD(d), { total: 0, count: 0 })
    }
    for (const s of trendSales) {
      if (!isCompleted(s.status)) continue
      const day = toYMD(new Date(s.createdAt))
      const bucket = trendMap.get(day) || { total: 0, count: 0 }
      bucket.total += s.total; bucket.count += 1
      trendMap.set(day, bucket)
    }
    const salesTrend = Array.from(trendMap.entries()).map(([date, v]) => ({ date, ...v }))

    // Payment mode breakdown
    const paymentBreakdown: Record<string, { count: number; total: number }> = {}
    for (const s of trendSales) {
      if (!isCompleted(s.status)) continue
      const mode = s.paymentMode || 'Unknown'
      if (!paymentBreakdown[mode]) paymentBreakdown[mode] = { count: 0, total: 0 }
      paymentBreakdown[mode].count++; paymentBreakdown[mode].total += s.total
    }

    // Top products + categories — FIXED: parse double-encoded items
    const salesForAgg = await db.sale.findMany({
      where: { createdAt: { gte: currentStart, lte: periodEnd }, ...paymentFilter },
      select: { items: true, status: true },
    })

    const productAgg = new Map<string, { productId: string; productName: string; totalRevenue: number; totalQuantity: number }>()
    const productIdToCategory = new Map(allProducts.map(p => [p.id, p.categoryId || 'uncategorised']))
    const categoryAgg = new Map<string, { categoryId: string; totalRevenue: number }>()

    for (const s of salesForAgg) {
      if (!isCompleted(s.status)) continue
      let items: any[] = []
      try {
        const parsed = JSON.parse(s.items)
        if (Array.isArray(parsed)) {
          items = parsed.map((item: any) => {
            if (typeof item === 'string') {
              try { return JSON.parse(item) } catch { return null }
            }
            return item
          }).filter(Boolean)
        }
      } catch { continue }

      for (const it of items) {
        const productId = it.productId || it.id || ''
        const productName = it.productName || it.name || ''
        const quantity = it.quantity || 0
        const subtotal = it.subtotal || (it.price * it.quantity) || 0

        if (!productId) continue

        const ex = productAgg.get(productId) || { productId, productName, totalRevenue: 0, totalQuantity: 0 }
        ex.productName = ex.productName || productName
        ex.totalRevenue += subtotal
        ex.totalQuantity += quantity
        productAgg.set(productId, ex)

        const cat = productIdToCategory.get(productId) || 'uncategorised'
        const exCat = categoryAgg.get(cat) || { categoryId: cat, totalRevenue: 0 }
        exCat.totalRevenue += subtotal
        categoryAgg.set(cat, exCat)
      }
    }

    const topProducts = Array.from(productAgg.values()).sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, 5)
    const categoryMap = new Map(categories.map(c => [c.id, c.name]))
    const topCategories = Array.from(categoryAgg.entries())
      .map(([cid, v]) => ({ categoryId: cid, categoryName: categoryMap.get(cid) || 'Uncategorised', totalRevenue: v.totalRevenue }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, 5)

    // Recent sales
    const recentSales5 = await db.sale.findMany({
      where: paymentFilter,
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, invoiceNumber: true, total: true, paymentMode: true, customerName: true, cashierName: true, status: true, createdAt: true },
    })

    return ok({
      range, paymentMode,
      todaySales: currentRevenue, todayTransactions: currentCount, todayAvgOrder: currentAvgOrder, todayReturns: currentReturns,
      prevSales: prevRevenue, prevTransactions: prevCount, prevAvgOrder: prevAvgOrder, prevReturns: prevReturns,
      salesChange: pctChange(currentRevenue, prevRevenue),
      transactionsChange: pctChange(currentCount, prevCount),
      avgOrderChange: pctChange(currentAvgOrder, prevAvgOrder),
      returnsChange: pctChange(currentReturns, prevReturns),
      lowStockCount, lowStockItems, totalStockValue,
      totalCustomers: customersCount, totalOutstandingCredit: customersOutstanding._sum.currentBalance || 0,
      salesTrend, paymentModeBreakdown: Object.entries(paymentBreakdown).map(([mode, v]) => ({ mode, ...v })),
      topProducts, topCategories,
      recentSales: recentSales5.map(s => ({
        id: s.id, invoiceNumber: s.invoiceNumber, total: s.total, paymentMode: s.paymentMode,
        customerName: s.customerName, cashierName: s.cashierName, status: s.status,
        createdAt: s.createdAt.toISOString(),
      })),
    })
  } catch (e) {
    return mapErr(e)
  }
}