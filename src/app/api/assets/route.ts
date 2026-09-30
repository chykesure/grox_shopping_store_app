// GET  /api/assets        — list assets (filter by ?status= & ?categoryId=)
// POST /api/assets        — create asset
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber, toDate, toInt } from '@/lib/api'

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

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_ASSETS)
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status')?.trim().toUpperCase() || ''
    const categoryId = searchParams.get('categoryId')?.trim() || ''
    const search = searchParams.get('search')?.trim() || ''

    const where: { status?: string; categoryId?: string; OR?: Array<Record<string, unknown>> } = {}
    if (status) where.status = status
    if (categoryId) where.categoryId = categoryId
    if (search) {
      where.OR = [
        { assetTag: { contains: search } },
        { name: { contains: search } },
        { serialNumber: { contains: search } },
        { location: { contains: search } },
      ]
    }

    const assets = await db.asset.findMany({
      where: where as any,
      orderBy: { purchaseDate: 'desc' },
    })
    return ok(assets.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_ASSETS)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    if (!name) return fail('Asset name is required', 400)

    const purchaseCost = toNumber(body.purchaseCost)
    const salvageValue = toNumber(body.salvageValue)
    const usefulLife = toInt(body.usefulLife)
    const purchaseDate = toDate(body.purchaseDate) || new Date()

    // Auto-generate asset tag: AST-YYYYMM-NNN
    const ymd = `${purchaseDate.getFullYear()}${String(purchaseDate.getMonth() + 1).padStart(2, '0')}`
    const prefix = `AST-${ymd}-`
    const todays = await db.asset.findMany({
      where: { assetTag: { startsWith: prefix } },
      select: { assetTag: true },
    })
    let maxSeq = 0
    for (const t of todays) {
      const m = t.assetTag.match(/(\d+)$/)
      if (m) maxSeq = Math.max(maxSeq, parseInt(m[1], 10))
    }
    const assetTag = (body.assetTag as string | undefined)?.trim() || `${prefix}${String(maxSeq + 1).padStart(3, '0')}`

    // Resolve category
    let categoryId: string | null = null
    let categoryName: string | null = null
    if (body.categoryId) {
      const cat = await db.assetCategory.findUnique({ where: { id: body.categoryId } })
      if (cat) {
        categoryId = cat.id
        categoryName = cat.name
        if (!usefulLife && cat.usefulLife) {
          // use category default if not specified
        }
      }
    }

    const asset = await db.asset.create({
      data: {
        assetTag,
        name,
        categoryId,
        categoryName,
        description: (body.description as string | undefined)?.trim() || null,
        serialNumber: (body.serialNumber as string | undefined)?.trim() || null,
        location: (body.location as string | undefined)?.trim() || null,
        assignedTo: (body.assignedTo as string | undefined)?.trim() || null,
        purchaseDate,
        purchaseCost,
        currentValue: purchaseCost, // starts at full cost
        salvageValue,
        usefulLife: usefulLife || 5,
        status: ((body.status as string | undefined) || 'IN_SERVICE').toUpperCase(),
        condition: ((body.condition as string | undefined) || 'GOOD').toUpperCase(),
      },
    })
    return created(serialize(asset))
  } catch (e) {
    return mapErr(e)
  }
}
