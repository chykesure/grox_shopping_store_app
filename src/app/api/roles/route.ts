import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission, invalidateRoleCache } from '@/lib/auth'
import { PERMISSIONS, ROLE_PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const dbRoles = await db.role.findMany({ orderBy: { name: 'asc' } })
    const defaultRoles = Object.keys(ROLE_PERMISSIONS).map(name => ({
      id: `default-${name}`, name, permissions: ROLE_PERMISSIONS[name],
      isSystem: true, isCustom: false, userCount: 0,
    }))
    const userCounts = await db.user.groupBy({ by: ['role'], _count: { _all: true } })
    const countMap = new Map(userCounts.map(u => [u.role, u._count._all]))
    const merged = new Map<string, any>()
    for (const r of defaultRoles) merged.set(r.name, { ...r, userCount: countMap.get(r.name) || 0 })
    for (const r of dbRoles) {
      let perms: string[] = []
      try { perms = JSON.parse(r.permissions) as string[] } catch {}
      merged.set(r.name, {
        id: r.id, name: r.name, permissions: perms,
        isSystem: ['CASHIER','MANAGER','ADMIN','SUPER_ADMIN'].includes(r.name),
        isCustom: !['CASHIER','MANAGER','ADMIN','SUPER_ADMIN'].includes(r.name),
        userCount: countMap.get(r.name) || 0,
      })
    }
    return ok([...merged.values()])
  } catch (e) { return mapErr(e) }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim().toUpperCase().replace(/\s+/g, '_')
    if (!name) return fail('Role name is required', 400)
    if (name === 'SUPER_ADMIN') return fail('Cannot modify SUPER_ADMIN', 400)
    const permissions = Array.isArray(body.permissions) ? body.permissions as string[] : []
    const role = await db.role.upsert({
      where: { name },
      update: { permissions: JSON.stringify(permissions) },
      create: { name, permissions: JSON.stringify(permissions) },
    })
    invalidateRoleCache(role.name) // permission edits apply immediately to cached lookups
    const userCount = await db.user.count({ where: { role: name } })
    return ok({ id: role.id, name: role.name, permissions, isSystem: ['CASHIER','MANAGER','ADMIN','SUPER_ADMIN'].includes(role.name), isCustom: !['CASHIER','MANAGER','ADMIN','SUPER_ADMIN'].includes(role.name), userCount })
  } catch (e) { return mapErr(e) }
}
