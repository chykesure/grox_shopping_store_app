// GET    /api/users/[id]
// PUT    /api/users/[id]  — update email/username/role/status/forcePasswordChange
// DELETE /api/users/[id]  — soft delete (status=INACTIVE)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'
import type { Role, Status } from '@/lib/types'

interface Params { params: Promise<{ id: string }> }

function serialize(u: {
  id: string
  email: string
  username: string
  role: string
  status: string
  forcePasswordChange: boolean
  lastLogin: Date | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    role: u.role as Role,
    status: u.status as Status,
    forcePasswordChange: u.forcePasswordChange,
    lastLogin: u.lastLogin?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const { id } = await params
    const user = await db.user.findUnique({ where: { id } })
    if (!user) return fail('User not found', 404)
    return ok(serialize(user))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const { id } = await params
    const body = await req.json().catch(() => ({}))

    const data: Record<string, unknown> = {}
    if (typeof body.email === 'string' && body.email.trim()) {
      data.email = body.email.trim().toLowerCase()
    }
    if (typeof body.username === 'string' && body.username.trim()) {
      data.username = body.username.trim()
    }
    if (typeof body.role === 'string') {
      // FIX: accept any role that exists in the DB (RBAC custom roles), not
      // just the 4 hardcoded system roles — custom roles used to be rejected.
      const SYSTEM_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CASHIER']
      const roleOk = SYSTEM_ROLES.includes(body.role) ||
        Boolean(await db.role.findUnique({ where: { name: body.role } }).catch(() => null))
      if (!roleOk) {
        return fail('Invalid role', 400)
      }
      data.role = body.role
    }
    if (typeof body.status === 'string') {
      if (!['ACTIVE', 'INACTIVE'].includes(body.status)) {
        return fail('Invalid status', 400)
      }
      data.status = body.status
    }
    if (typeof body.forcePasswordChange === 'boolean') {
      data.forcePasswordChange = body.forcePasswordChange
    }

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.user.update({ where: { id }, data })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const { id } = await params
    // Soft delete — preserves audit integrity
    await db.user.update({ where: { id }, data: { status: 'INACTIVE' } })
    return ok({ deactivated: true })
  } catch (e) {
    return mapErr(e)
  }
}
