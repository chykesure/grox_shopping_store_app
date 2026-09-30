// GET    /api/categories      — list all categories (with product counts)
// POST   /api/categories      — create a category (requires PRODUCTS or CATEGORIES_MANAGE)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, created, mapErr } from '@/lib/api'

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_VIEW)
    const categories = await db.category.findMany({
      orderBy: { name: 'asc' },
    })
    // Count products per category — no Prisma relation, so do it via a single groupBy
    const counts = await db.product.groupBy({
      by: ['categoryId'],
      _count: { _all: true },
    })
    const countMap = new Map(counts.map((c) => [c.categoryId ?? '', c._count._all]))

    const data = categories.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      productCount: countMap.get(c.id) ?? 0,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }))
    return ok(data)
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.CATEGORIES_MANAGE)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    const description = (body.description as string | undefined)?.trim() || null
    if (!name) return fail('Category name is required', 400)

    const category = await db.category.create({
      data: { name, description },
    })
    return created({
      id: category.id,
      name: category.name,
      description: category.description,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    })
  } catch (e) {
    return mapErr(e)
  }
}
