// GET /api/stock/movements — list recent LedgerEntry records.
// Supports ?productId=, ?type=, ?startDate=, ?endDate=
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr, toDate, dateRange } from '@/lib/api'

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.INVENTORY_LEDGER_VIEW)
    const { searchParams } = new URL(req.url)
    const productId = searchParams.get('productId') || undefined
    const type = searchParams.get('type') || undefined
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))

    const where: Record<string, unknown> = {}
    if (productId) where.productId = productId
    if (type) where.type = type
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    const entries = await db.ledgerEntry.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 10000,
    })

    return ok(entries.map((e) => ({
      id: e.id,
      productId: e.productId,
      productName: e.productName,
      sku: e.sku,
      supplierId: e.supplierId,
      type: e.type,
      quantityIn: e.quantityIn,
      quantityOut: e.quantityOut,
      balanceAfter: e.balanceAfter,
      costPrice: e.costPrice,
      sellingPrice: e.sellingPrice,
      referenceType: e.referenceType,
      referenceId: e.referenceId,
      referenceNumber: e.referenceNumber,
      note: e.note,
      recordedBy: e.recordedBy,
      recordedByName: e.recordedByName,
      createdAt: e.createdAt.toISOString(),
    })))
  } catch (e) {
    return mapErr(e)
  }
}
