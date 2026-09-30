// GET    /api/hr/departments/[id]
// PUT    /api/hr/departments/[id]
// DELETE /api/hr/departments/[id]
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

function serialize(d: {
  id: string
  name: string
  description: string | null
  headName: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    headName: d.headName,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { id } = await params
    const d = await db.department.findUnique({ where: { id } })
    if (!d) return fail('Department not found', 404)
    return ok(serialize(d))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const data: Record<string, unknown> = {}
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (body.description !== undefined) data.description = (body.description as string | null)?.trim() || null
    if (body.headName !== undefined) data.headName = (body.headName as string | null)?.trim() || null

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.department.update({ where: { id }, data })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { id } = await params
    await db.department.delete({ where: { id } })
    return ok({ deleted: true })
  } catch (e) {
    return mapErr(e)
  }
}
