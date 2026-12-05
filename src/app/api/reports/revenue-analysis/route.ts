import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'
import type { SaleItem } from '@/lib/types'

interface Params { }

function periodRange(period: string): { start: Date; end: Date; prevStart: Date; prevEnd: Date; label: string } {
  const end = new Date(); const start = new Date(); let label = 'Today'
  switch (period) {
    case 'today': start.setHours(0, 0, 0, 0); label = 'Today'; break
    case 'week': start.setDate(start.getDate() - 6); start.setHours(0, 0, 0, 0); label = 'Last 7 days'; break
    // 'month' = the current calendar month, starting on the 1st (e.g. Dec 1 when in December)
    case 'month': start.setDate(1); start.setHours(0, 0, 0, 0); label = 'This month'; break
    // '2months' = from the 1st of the previous month up to now (matches the Reports page)
    // NOTE: setDate(1) must run BEFORE setMonth — otherwise Mar 31 -> Feb 31 overflows
    case '2months': start.setDate(1); start.setMonth(start.getMonth() - 1); start.setHours(0, 0, 0, 0); label = 'Last 2 months'; break
    case 'year': start.setFullYear(start.getFullYear() - 1); start.setHours(0, 0, 0, 0); label = 'Last 12 months'; break
    default: start.setFullYear(2020, 0, 1); label = 'All time'; break
  }
  const prevEnd = new Date(start); const span = end.getTime() - start.getTime()
  const prevStart = new Date(start.getTime() - span)
  return { start, end, prevStart, prevEnd, label }
}

export async function GET(req: NextRequest, _params: Params) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_REVENUE)
    const { searchParams } = new URL(req.url)
    const period = searchParams.get('period') || 'month'
    const { start, end, prevStart, prevEnd, label } = periodRange(period)
    const [sales, prevSales, returns, products] = await Promise.all([
      db.sale.findMany({ where: { createdAt: { gte: start, lte: end } }, select: { id: true, items: true, subtotal: true, discount: true, total: true, paymentMode: true, status: true, createdAt: true, customerName: true }, take: 20000 }),
      db.sale.findMany({ where: { createdAt: { gte: prevStart, lt: prevEnd } }, select: { total: true, status: true, createdAt: true }, take: 20000 }),
      db.salesReturn.findMany({ where: { createdAt: { gte: start, lte: end } }, select: { totalRefund: true, createdAt: true }, take: 5000 }),
      db.product.findMany({ select: { id: true, name: true, costPrice: true, sellingPrice: true, categoryId: true } }),
    ])
    const costMap = new Map(products.map(p => [p.id, p]))
    let totalSales = 0, totalCost = 0, totalDiscount = 0, txns = 0, totalItemsSold = 0
    const dailyMap = new Map<string, { sales: number; cost: number; profit: number; txns: number }>()
    const hourMap = new Array(24).fill(0).map(() => ({ sales: 0, txns: 0, profit: 0 }))
    const dowMap = new Array(7).fill(0).map(() => ({ sales: 0, txns: 0, profit: 0 }))
    const productAgg = new Map<string, { name: string; qty: number; revenue: number; cost: number; profit: number }>()
    for (const s of sales) {
      if (s.status !== 'COMPLETED' && s.status !== 'PARTIALLY_RETURNED') continue
      totalSales += Number(s.total); totalDiscount += Number(s.discount); txns++
      const d = new Date(s.createdAt); const dayKey = d.toISOString().slice(0, 10)
      const hour = d.getHours(); const dow = d.getDay()
      let items: SaleItem[] = []; try { items = JSON.parse(s.items) as SaleItem[] } catch { }
      let saleCost = 0
      for (const it of items) {
        const cp = Number(costMap.get(it.productId)?.costPrice || 0); const lineCost = cp * Number(it.quantity)
        saleCost += lineCost; totalItemsSold += Number(it.quantity)
        const existing = productAgg.get(it.productId) || { name: it.productName, qty: 0, revenue: 0, cost: 0, profit: 0 }
        existing.qty += Number(it.quantity); existing.revenue += Number(it.subtotal); existing.cost += lineCost; existing.profit += Number(it.subtotal) - lineCost
        productAgg.set(it.productId, existing)
      }
      totalCost += saleCost; const profit = Number(s.total) - saleCost
      const day = dailyMap.get(dayKey) || { sales: 0, cost: 0, profit: 0, txns: 0 }
      day.sales += Number(s.total); day.cost += saleCost; day.profit += profit; day.txns++
      dailyMap.set(dayKey, day)
      hourMap[hour].sales += Number(s.total); hourMap[hour].txns++; hourMap[hour].profit += profit
      dowMap[dow].sales += Number(s.total); dowMap[dow].txns++; dowMap[dow].profit += profit
    }
    let totalReturns = 0
    for (const r of returns) totalReturns += Number(r.totalRefund)
    let prevTotalSales = 0, prevTxns = 0
    for (const s of prevSales) { if (s.status !== 'COMPLETED' && s.status !== 'PARTIALLY_RETURNED') continue; prevTotalSales += Number(s.total); prevTxns++ }
    const netSales = totalSales - totalReturns; const grossProfit = netSales - totalCost
    const profitMargin = totalSales > 0 ? (grossProfit / totalSales) * 100 : 0
    const avgOrder = txns > 0 ? totalSales / txns : 0
    const returnRate = totalSales > 0 ? (totalReturns / totalSales) * 100 : 0
    const salesGrowth = prevTotalSales > 0 ? ((totalSales - prevTotalSales) / prevTotalSales) * 100 : 0
    const txnGrowth = prevTxns > 0 ? ((txns - prevTxns) / prevTxns) * 100 : 0
    const daily = Array.from(dailyMap.entries()).map(([date, v]) => ({ date, ...v, margin: v.sales > 0 ? (v.profit / v.sales) * 100 : 0 })).sort((a, b) => (a.date < b.date ? -1 : 1))
    const hourBuckets = hourMap.map((h, i) => ({ hour: i, label: `${i.toString().padStart(2, '0')}:00`, sales: h.sales, txns: h.txns, profit: h.profit }))
    const dowLabels = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    const dowBuckets = dowMap.map((d, i) => ({ day: i, label: dowLabels[i], short: dowLabels[i].slice(0, 3), sales: d.sales, txns: d.txns, profit: d.profit }))
    const profitLeaders = Array.from(productAgg.values()).sort((a, b) => b.profit - a.profit).slice(0, 10).map((p, i) => ({ rank: i + 1, name: p.name, qty: p.qty, revenue: p.revenue, cost: p.cost, profit: p.profit, margin: p.revenue > 0 ? (p.profit / p.revenue) * 100 : 0 }))
    const revenueLeaders = Array.from(productAgg.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 20)
    const totalRevenueAll = revenueLeaders.reduce((a, p) => a + p.revenue, 0)
    let cumulative = 0
    const pareto = revenueLeaders.map((p, i) => { cumulative += p.revenue; return { rank: i + 1, name: p.name, revenue: p.revenue, cumulativePct: totalRevenueAll > 0 ? (cumulative / totalRevenueAll) * 100 : 0 } })
    const peakHour = hourBuckets.reduce((a, b) => (b.sales > a.sales ? b : a), hourBuckets[0])
    const peakDow = dowBuckets.reduce((a, b) => (b.sales > a.sales ? b : a), dowBuckets[0])
    const bestMarginProduct = Array.from(productAgg.values()).filter(p => p.revenue > 1000).sort((a, b) => (b.revenue > 0 ? b.profit / b.revenue : 0) - (a.revenue > 0 ? a.profit / a.revenue : 0))[0]
    return ok({
      label, period, dateRange: { start: start.toISOString(), end: end.toISOString() }, generatedAt: new Date().toISOString(),
      hero: { netSales, grossProfit, profitMargin, avgOrder, salesGrowth, txnGrowth, prevTotalSales, prevTxns },
      waterfall: [{ label: 'Gross Sales', value: totalSales, type: 'positive' }, { label: 'Returns', value: -totalReturns, type: 'negative' }, { label: 'COGS', value: -totalCost, type: 'negative' }, { label: 'Gross Profit', value: grossProfit, type: 'result' }],
      secondary: { totalCost, totalReturns, totalDiscount, returnRate, totalTransactions: txns, totalItemsSold, uniqueProducts: productAgg.size, bestMarginProduct: bestMarginProduct ? { name: bestMarginProduct.name, margin: (bestMarginProduct.profit / bestMarginProduct.revenue) * 100, profit: bestMarginProduct.profit } : null },
      daily, hourly: hourBuckets, peakHour, dayOfWeek: dowBuckets, peakDow, profitLeaders, pareto,
    })
  } catch (e) { return mapErr(e) }
}
