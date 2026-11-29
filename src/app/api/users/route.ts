// GET    /api/users — list all users (no passwordHash)
// POST   /api/users — create user (hashPassword, default role CASHIER, default password "1234")
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission, hashPassword } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr } from '@/lib/api'
import type { Role, Status } from '@/lib/types'

const SYSTEM_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'CASHIER']

/**
 * FIX: the role whitelist used to be hardcoded to the 4 system roles, so roles
 * created in the RBAC view could never be assigned to a user (the API rejected
 * them with "Invalid role"). Now any role that exists as a DB Role row is valid.
 */
async function isValidRole(role: string): Promise<boolean> {
  if (SYSTEM_ROLES.includes(role)) return true
  try {
    return Boolean(await db.role.findUnique({ where: { name: role } }))
  } catch {
    return false
  }
}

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

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const users = await db.user.findMany({
      orderBy: { createdAt: 'desc' },
    })
    return ok(users.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const body = await req.json().catch(() => ({}))

    const email = (body.email as string | undefined)?.trim().toLowerCase()
    const username = (body.username as string | undefined)?.trim()
    if (!email || !username) return fail('Email and username are required', 400)

    const role = (body.role as string | undefined) || 'CASHIER'
    if (!(await isValidRole(role))) {
      return fail('Invalid role', 400)
    }

    const password = (body.password as string | undefined)?.trim() || '1234'
    const status = (body.status as string | undefined) === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE'
    const forcePasswordChange = body.forcePasswordChange !== false // default true

    const existing = await db.user.findFirst({
      where: { OR: [{ email }, { username }] },
    })
    if (existing) return fail('A user with that email or username already exists', 409)

    const user = await db.user.create({
      data: {
        email,
        username,
        passwordHash: hashPassword(password),
        role,
        status,
        forcePasswordChange,
      },
    })

    return created(serialize(user))
  } catch (e) {
    return mapErr(e)
  }
}
