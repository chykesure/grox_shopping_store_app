// GET /api/stock/balance — every product's current stock balance
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'

export async function GET(_req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.INVENTORY_VIEW)
    const rows = await db.stock.findMany({ orderBy: { productName: 'asc' } })
    return ok(rows.map((s) => ({
      productId: s.productId,
      productName: s.productName,
      sku: s.sku,
      quantity: s.quantity,
      stockBalance: s.stockBalance,
      costPrice: s.costPrice,
      sellingPrice: s.sellingPrice,
      wholesalePrice: s.wholesalePrice,
    })))
  } catch (e) {
    return mapErr(e)
  }
}
