// GET /api/reports/inventory — stock valuation summary
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'

export async function GET(_req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.REPORTS_INVENTORY)
    const [stocks, products] = await Promise.all([
      db.stock.findMany(),
      db.product.findMany({ select: { id: true, minQty: true, isActive: true } }),
    ])
    const productMap = new Map(products.map((p) => [p.id, p]))

    let totalStockValue = 0
    let totalRetailValue = 0
    let lowStockItems = 0

    for (const s of stocks) {
      totalStockValue += s.quantity * s.costPrice
      totalRetailValue += s.quantity * s.sellingPrice
      const p = productMap.get(s.productId)
      const min = p?.minQty ?? 0
      if (s.quantity <= min) lowStockItems += 1
    }

    return ok({
      totalStockValue,
      totalRetailValue,
      potentialProfit: totalRetailValue - totalStockValue,
      lowStockItems,
      totalSku: stocks.length,
    })
  } catch (e) {
    return mapErr(e)
  }
}
