// Grox Supermarket — auth helpers
// Cookie-based session, scrypt password hashing (no extra deps needed)
import { scryptSync, randomBytes } from 'crypto'
import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'
import { db } from '@/lib/db'
import { hasPermission } from '@/lib/constants'
import type { SafeUser, Role } from '@/lib/types'

const SESSION_COOKIE = 'grox_session'
const SESSION_MAX_AGE = 60 * 60 * 24 * 7  // 7 days in seconds

function getSecret(): string {
  const secret = process.env.AUTH_SECRET
  if (secret) return secret
  if (process.env.NODE_ENV !== 'production') {
    return 'grox-supermarket-dev-secret-change-in-production-7f3a9b2c1e'
  }
  throw new Error('AUTH_SECRET environment variable is required in production')
}

function encodeSecret(secret: string): Uint8Array {
  return new TextEncoder().encode(secret)
}

// ============================================================
// Password hashing using Node's built-in scrypt
// ============================================================

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    if (!stored.startsWith('scrypt:')) {
      // Legacy bcrypt hashes from old system — try bcrypt comparison
      // For now, fail; we'll force password reset for migrated users
      return false
    }
    const [, salt, hash] = stored.split(':')
    const testHash = scryptSync(password, salt, 64).toString('hex')
    // Constant-time comparison
    if (testHash.length !== hash.length) return false
    let diff = 0
    for (let i = 0; i < testHash.length; i++) {
      diff |= testHash.charCodeAt(i) ^ hash.charCodeAt(i)
    }
    return diff === 0
  } catch {
    return false
  }
}

// ============================================================
// JWT session token (signed with JOSE — works in edge/serverless)
// ============================================================

export async function createSessionToken(payload: { userId: string; role: string }): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(encodeSecret(getSecret()))
}

export async function verifySessionToken(token: string): Promise<{ userId: string; role: string } | null> {
  try {
    const { payload } = await jwtVerify(token, encodeSecret(getSecret()))
    return { userId: payload.userId as string, role: payload.role as string }
  } catch {
    return null
  }
}

// ============================================================
// Cookie helpers
// ============================================================

export async function setSessionCookie(token: string) {
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  })
}

export async function clearSessionCookie() {
  const cookieStore = await cookies()
  cookieStore.delete(SESSION_COOKIE)
}

export async function getSessionToken(): Promise<string | undefined> {
  const cookieStore = await cookies()
  return cookieStore.get(SESSION_COOKIE)?.value
}

// ============================================================
// Current user — call from server components / API routes
// ============================================================

export async function getCurrentUser(): Promise<SafeUser | null> {
  try {
    const token = await getSessionToken()
    if (!token) return null
    const payload = await verifySessionToken(token)
    if (!payload) return null
    const user = await db.user.findUnique({
      where: { id: payload.userId },
    })
    if (!user || user.status !== 'ACTIVE') return null
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role as Role,
      status: user.status as 'ACTIVE' | 'INACTIVE',
      forcePasswordChange: user.forcePasswordChange,
      lastLogin: user.lastLogin?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
    }
  } catch (err) {
    console.error('[getCurrentUser] error:', err)
    return null
  }
}

export async function requireUser(): Promise<SafeUser> {
  const user = await getCurrentUser()
  if (!user) {
    throw new Error('UNAUTHENTICATED')
  }
  return user
}

// PERF: every authenticated API call used to hit the Role table (a DB round
// trip) just to resolve permissions. Roles change rarely, so they are cached
// in-process for a short TTL. On remote Postgres this removes one network
// round trip from EVERY authenticated request — noticeable on search/scan
// endpoints where the cashier fires requests in quick succession. The roles
// API calls invalidateRoleCache() on write, so edits apply immediately; the
// TTL is only a safety net for role changes made outside this process.
const ROLE_PERM_TTL_MS = 30_000
const rolePermCache = new Map<string, { at: number; permissions: string[] | null }>()

export function invalidateRoleCache(name?: string) {
  if (name === undefined) rolePermCache.clear()
  else rolePermCache.delete(name)
}

export async function userHasPermission(user: SafeUser, permission: string): Promise<boolean> {
  // SUPER_ADMIN always has full access — a stale/legacy DB Role row must never
  // be able to lock the super admin out of the system.
  if (user.role === 'SUPER_ADMIN') return true
  // Check DB-stored role permissions first (RBAC override)
  let effectivePermissions: string[] | null = null
  try {
    const cached = rolePermCache.get(user.role)
    if (cached && Date.now() - cached.at < ROLE_PERM_TTL_MS) {
      effectivePermissions = cached.permissions
    } else {
      const dbRole = await db.role.findUnique({ where: { name: user.role } })
      if (dbRole) {
        try { effectivePermissions = JSON.parse(dbRole.permissions) as string[] } catch {}
      }
      rolePermCache.set(user.role, { at: Date.now(), permissions: effectivePermissions })
    }
  } catch {}
  if (effectivePermissions !== null) {
    return effectivePermissions.includes(permission)
  }
  return hasPermission(user.role, permission)
}

export async function requirePermission(permission: string): Promise<SafeUser> {
  const user = await requireUser()
  if (!(await userHasPermission(user, permission))) throw new Error('FORBIDDEN')
  return user
}
