// GET  /api/assets/categories       — list asset categories
// POST /api/assets/categories       — create category
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toInt } from '@/lib/api'

function serialize(c: {
  id: string
  name: string
  description: string | null
  usefulLife: number
  depreciationMethod: string
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    usefulLife: c.usefulLife,
    depreciationMethod: c.depreciationMethod,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }
}

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.ERP_ASSETS)
    const cats = await db.assetCategory.findMany({ orderBy: { name: 'asc' } })
    const withCounts = await Promise.all(cats.map(async c => {
      const assetCount = await db.asset.count({ where: { categoryId: c.id } })
      return { ...serialize(c), assetCount }
    }))
    return ok(withCounts)
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_ASSETS)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    if (!name) return fail('Category name is required', 400)

    const cat = await db.assetCategory.create({
      data: {
        name,
        description: (body.description as string | undefined)?.trim() || null,
        usefulLife: toInt(body.usefulLife) || 5,
        depreciationMethod: ((body.depreciationMethod as string | undefined) || 'STRAIGHT_LINE').toUpperCase(),
      },
    })
    return created(serialize(cat))
  } catch (e) {
    return mapErr(e)
  }
}
