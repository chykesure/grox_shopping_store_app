// POST /api/auth/login
// Body: { emailOrUsername, password }
// Looks up user by email OR username, verifies password, sets session cookie.
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import {
  verifyPassword,
  createSessionToken,
  setSessionCookie,
} from '@/lib/auth'
import type { SafeUser, Role } from '@/lib/types'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const { emailOrUsername, password } = body as { emailOrUsername?: string; password?: string }
    if (!emailOrUsername || !password) {
      return NextResponse.json({ error: 'Email/username and password are required' }, { status: 400 })
    }

    const identifier = emailOrUsername.trim().toLowerCase()
    const user = await db.user.findFirst({
      where: {
        OR: [{ email: identifier }, { username: identifier }],
      },
    })

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ error: 'Invalid email/username or password' }, { status: 401 })
    }

    if (user.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'This account is inactive. Contact an administrator.' }, { status: 403 })
    }

    const token = await createSessionToken({ userId: user.id, role: user.role })
    await setSessionCookie(token)
    await db.user.update({
      where: { id: user.id },
      data: { lastLogin: new Date() },
    })

    // Fetch effective permissions from DB Role table
    let effectivePermissions: string[] | null = null
    try {
      const dbRole = await db.role.findUnique({ where: { name: user.role } })
      if (dbRole) {
        try { effectivePermissions = JSON.parse(dbRole.permissions) as string[] } catch {}
      }
    } catch {}
    if (effectivePermissions === null) {
      const { ROLE_PERMISSIONS } = await import('@/lib/constants')
      effectivePermissions = ROLE_PERMISSIONS[user.role as string] || []
    }

    const safe: SafeUser = {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role as Role,
      status: user.status as 'ACTIVE' | 'INACTIVE',
      forcePasswordChange: user.forcePasswordChange,
      lastLogin: new Date().toISOString(),
      createdAt: user.createdAt.toISOString(),
    }
    return NextResponse.json({ data: safe, permissions: effectivePermissions })
  } catch (e) {
    console.error('[auth/login] error:', e)
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
