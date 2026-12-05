// POST /api/auth/login
// Body: { emailOrUsername, password }
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import {
  verifyPassword,
  createSessionToken,
  setSessionCookie,
} from '@/lib/auth'
import type { SafeUser, Role } from '@/lib/types'

// Retry wrapper — retries on connection pool exhaustion
async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  try {
    return await fn()
  } catch (e: any) {
    if (retries > 0 && (
      e?.message?.includes('EMAXCONNSESSION') ||
      e?.message?.includes('Timed out') ||
      e?.message?.includes('Connection') ||
      e?.message?.includes('max clients')
    )) {
      await new Promise(r => setTimeout(r, 500))
      return withRetry(fn, retries - 1)
    }
    throw e
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const { emailOrUsername, password } = body as { emailOrUsername?: string; password?: string }
    if (!emailOrUsername || !password) {
      return NextResponse.json({ error: 'Email/username and password are required' }, { status: 400 })
    }

    const identifier = emailOrUsername.trim().toLowerCase()

    // Wrap Prisma call with retry — survives connection pool exhaustion
    const user = await withRetry(() =>
      db.user.findFirst({
        where: {
          OR: [{ email: identifier }, { username: identifier }],
        },
      })
    )

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ error: 'Invalid email/username or password' }, { status: 401 })
    }

    if (user.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'This account is inactive. Contact an administrator.' }, { status: 403 })
    }

    const token = await createSessionToken({ userId: user.id, role: user.role })
    await setSessionCookie(token)

    // Update lastLogin with retry
    await withRetry(() =>
      db.user.update({
        where: { id: user.id },
        data: { lastLogin: new Date() },
      })
    )

    // Fetch effective permissions from DB Role table
    let effectivePermissions: string[] | null = null
    try {
      const dbRole = await withRetry(() => db.role.findUnique({ where: { name: user.role } }))
      if (dbRole) {
        try { effectivePermissions = JSON.parse(dbRole.permissions) as string[] } catch { }
      }
    } catch { }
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
  } catch (e: any) {
    console.error('[auth/login] error:', e)

    // Return a user-friendly message for connection errors
    const msg = e?.message || ''
    if (msg.includes('EMAXCONNSESSION') || msg.includes('max clients')) {
      return NextResponse.json(
        { error: 'Database is busy. Please wait 5 seconds and try again.' },
        { status: 503 }
      )
    }
    if (msg.includes('Timed out') || msg.includes('timeout')) {
      return NextResponse.json(
        { error: 'Request timed out. Please try again.' },
        { status: 504 }
      )
    }

    return NextResponse.json({ error: 'Login failed. Please try again.' }, { status: 500 })
  }
}