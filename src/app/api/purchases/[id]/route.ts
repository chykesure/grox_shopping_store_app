// GET    /api/purchases/[id]
// PUT    /api/purchases/[id]  (update status / note)
// DELETE /api/purchases/[id]  (soft cancel — only if PENDING)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'
import type { PurchaseItem, PurchaseStatus } from '@/lib/types'

interface Params { params: Promise<{ id: string }> }

function serialize(p: {
  id: string
  reference: string
  supplierId: string
  supplierName: string
  items: string
  total: number
  status: string
  note: string | null
  createdAt: Date
  updatedAt: Date
}) {
  let items: PurchaseItem[] = []
  try { items = JSON.parse(p.items) as PurchaseItem[] } catch { items = [] }
  return {
    id: p.id,
    reference: p.reference,
    supplierId: p.supplierId,
    supplierName: p.supplierName,
    items,
    total: p.total,
    status: p.status as PurchaseStatus,
    note: p.note,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.PURCHASES_VIEW)
    const { id } = await params
    const purchase = await db.purchase.findUnique({ where: { id } })
    if (!purchase) return fail('Purchase not found', 404)
    return ok(serialize(purchase))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.PURCHASES_MANAGE)
    const { id } = await params
    const body = await req.json().catch(() => ({}))

    const data: Record<string, unknown> = {}
    if (typeof body.status === 'string') data.status = body.status
    if (typeof body.note === 'string') data.note = body.note.trim()

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.purchase.update({ where: { id }, data })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.PURCHASES_MANAGE)
    const { id } = await params
    const purchase = await db.purchase.findUnique({ where: { id } })
    if (!purchase) return fail('Purchase not found', 404)
    if (purchase.status !== 'PENDING') {
      return fail('Only PENDING purchases can be cancelled', 400)
    }
    await db.purchase.update({ where: { id }, data: { status: 'CANCELLED' } })
    return ok({ cancelled: true })
  } catch (e) {
    return mapErr(e)
  }
}
