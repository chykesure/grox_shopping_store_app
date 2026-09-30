// GET    /api/categories/[id]  — single category
// PUT    /api/categories/[id]  — update name/description
// DELETE /api/categories/[id]  — only if no products reference it
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.PRODUCTS_VIEW)
    const { id } = await params
    const category = await db.category.findUnique({ where: { id } })
    if (!category) return fail('Category not found', 404)
    return ok({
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

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.CATEGORIES_MANAGE)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const data: { name?: string; description?: string | null } = {}
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (body.description !== undefined) data.description = (body.description as string | null)?.trim() || null
    if (Object.keys(data).length === 0) return fail('No fields to update', 400)

    const updated = await db.category.update({ where: { id }, data })
    return ok({
      id: updated.id,
      name: updated.name,
      description: updated.description,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    })
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.CATEGORIES_MANAGE)
    const { id } = await params
    const productCount = await db.product.count({ where: { categoryId: id } })
    if (productCount > 0) {
      return fail(
        `Cannot delete category — ${productCount} product(s) still reference it`,
        400,
      )
    }
    await db.category.delete({ where: { id } })
    return ok({ deleted: true })
  } catch (e) {
    return mapErr(e)
  }
}
