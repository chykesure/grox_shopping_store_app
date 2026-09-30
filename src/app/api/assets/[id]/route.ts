// GET    /api/assets/[id]
// PUT    /api/assets/[id]
// DELETE /api/assets/[id]
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toNumber, toDate, toInt } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

function serialize(a: {
  id: string
  assetTag: string
  name: string
  categoryId: string | null
  categoryName: string | null
  description: string | null
  serialNumber: string | null
  location: string | null
  assignedTo: string | null
  purchaseDate: Date
  purchaseCost: number
  currentValue: number
  salvageValue: number
  usefulLife: number
  status: string
  condition: string
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: a.id,
    assetTag: a.assetTag,
    name: a.name,
    categoryId: a.categoryId,
    categoryName: a.categoryName,
    description: a.description,
    serialNumber: a.serialNumber,
    location: a.location,
    assignedTo: a.assignedTo,
    purchaseDate: a.purchaseDate.toISOString(),
    purchaseCost: a.purchaseCost,
    currentValue: a.currentValue,
    salvageValue: a.salvageValue,
    usefulLife: a.usefulLife,
    status: a.status,
    condition: a.condition,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_ASSETS)
    const { id } = await params
    const asset = await db.asset.findUnique({ where: { id } })
    if (!asset) return fail('Asset not found', 404)
    // Fetch logs explicitly — there is no explicit relation field on Asset
    const logs = await db.assetLog.findMany({
      where: { assetId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    return ok({
      ...serialize(asset),
      logs: logs.map(l => ({
        id: l.id,
        eventType: l.eventType,
        amount: l.amount,
        description: l.description,
        recordedByName: l.recordedByName,
        createdAt: l.createdAt.toISOString(),
      })),
    })
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_ASSETS)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const data: Record<string, unknown> = {}

    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (typeof body.assetTag === 'string' && body.assetTag.trim()) data.assetTag = body.assetTag.trim()
    if (typeof body.description === 'string') data.description = body.description.trim() || null
    if (typeof body.serialNumber === 'string') data.serialNumber = body.serialNumber.trim() || null
    if (typeof body.location === 'string') data.location = body.location.trim() || null
    if (typeof body.assignedTo === 'string') data.assignedTo = body.assignedTo.trim() || null
    if (body.purchaseDate !== undefined) data.purchaseDate = toDate(body.purchaseDate) || new Date()
    if (body.purchaseCost !== undefined) data.purchaseCost = toNumber(body.purchaseCost)
    if (body.currentValue !== undefined) data.currentValue = toNumber(body.currentValue)
    if (body.salvageValue !== undefined) data.salvageValue = toNumber(body.salvageValue)
    if (body.usefulLife !== undefined) data.usefulLife = toInt(body.usefulLife)
    if (typeof body.status === 'string') data.status = body.status.toUpperCase()
    if (typeof body.condition === 'string') data.condition = body.condition.toUpperCase()
    if (typeof body.categoryName === 'string') data.categoryName = body.categoryName.trim() || null

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.asset.update({ where: { id }, data })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_ASSETS)
    const { id } = await params
    await db.assetLog.deleteMany({ where: { assetId: id } })
    await db.asset.delete({ where: { id } })
    return ok({ deleted: true })
  } catch (e) {
    return mapErr(e)
  }
}
