// GET /api/reports/sales — sales summary.
// Supports ?startDate, ?endDate, ?cashierId, ?paymentMode.
// Returns { totalSales, totalTransactions, averageOrderValue, items: Sale[] }
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toDate, dateRange } from '@/lib/api'
import type { SaleItem, PaymentMode, SaleStatus } from '@/lib/types'

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_SALES)
    const { searchParams } = new URL(req.url)
    const cashierId = searchParams.get('cashierId') || undefined
    const paymentMode = searchParams.get('paymentMode') || undefined
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))

    const where: Record<string, unknown> = {}
    if (cashierId) where.cashierId = cashierId
    if (paymentMode) where.paymentMode = paymentMode
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    const sales = await db.sale.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    })

    const totalSales = sales.reduce((acc, s) => acc + s.total, 0)
    const totalTransactions = sales.length
    const averageOrderValue = totalTransactions > 0 ? totalSales / totalTransactions : 0

    return ok({
      totalSales,
      totalTransactions,
      averageOrderValue,
      items: sales.map((s) => {
        let items: SaleItem[] = []
        try { items = JSON.parse(s.items) as SaleItem[] } catch { items = [] }
        return {
          id: s.id,
          invoiceNumber: s.invoiceNumber,
          items,
          subtotal: s.subtotal,
          discount: s.discount,
          total: s.total,
          paymentMode: s.paymentMode as PaymentMode,
          customerId: s.customerId,
          customerName: s.customerName,
          cashierId: s.cashierId,
          cashierName: s.cashierName,
          status: s.status as SaleStatus,
          note: s.note,
          createdAt: s.createdAt.toISOString(),
          updatedAt: s.updatedAt.toISOString(),
        }
      }),
    })
  } catch (e) {
    return mapErr(e)
  }
}
