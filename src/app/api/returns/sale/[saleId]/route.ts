// GET /api/returns/sale/[saleId] — list all returns for a sale
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'
import type { ReturnItem, PaymentMode } from '@/lib/types'

interface Params { params: Promise<{ saleId: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.POS_RETURNS)
    const { saleId } = await params
    const returns = await db.salesReturn.findMany({
      where: { saleId },
      orderBy: { createdAt: 'desc' },
    })
    return ok(returns.map((r) => {
      let items: ReturnItem[] = []
      try { items = JSON.parse(r.items) as ReturnItem[] } catch { items = [] }
      return {
        id: r.id,
        saleId: r.saleId,
        invoiceNumber: r.invoiceNumber,
        items,
        totalRefund: r.totalRefund,
        refundMethod: r.refundMethod as PaymentMode,
        processedById: r.processedById,
        processedByName: r.processedByName,
        reason: r.reason,
        createdAt: r.createdAt.toISOString(),
      }
    }))
  } catch (e) {
    return mapErr(e)
  }
}
