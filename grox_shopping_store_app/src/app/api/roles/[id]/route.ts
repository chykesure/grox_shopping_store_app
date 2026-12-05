import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission, invalidateRoleCache } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const role = await db.role.findUnique({ where: { id } })
    if (!role) return fail('Role not found', 404)
    const data: Record<string, unknown> = {}
    if (Array.isArray(body.permissions)) data.permissions = JSON.stringify(body.permissions)
    if (typeof body.name === 'string') {
      const name = body.name.trim().toUpperCase().replace(/\s+/g, '_')
      const existing = await db.role.findUnique({ where: { name } })
      if (existing && existing.id !== id) return fail('Role name already exists', 409)
      data.name = name
    }
    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.role.update({ where: { id }, data })
    invalidateRoleCache(updated.name) // permission edits apply immediately to cached lookups
    return ok({ id: updated.id, name: updated.name, permissions: JSON.parse(updated.permissions) as string[] })
  } catch (e) { return mapErr(e) }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const { id } = await params
    const role = await db.role.findUnique({ where: { id } })
    if (!role) return fail('Role not found', 404)
    if (['SUPER_ADMIN','CASHIER','MANAGER','ADMIN'].includes(role.name)) return fail('System roles cannot be deleted', 400)
    const userCount = await db.user.count({ where: { role: role.name } })
    if (userCount > 0) return fail(`Cannot delete role with ${userCount} users`, 400)
    await db.role.delete({ where: { id } })
    invalidateRoleCache(role.name)
    return ok({ id, deleted: true })
  } catch (e) { return mapErr(e) }
}
