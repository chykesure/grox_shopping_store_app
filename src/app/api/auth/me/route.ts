// GET /api/auth/me — return the currently authenticated user (plus effective
// permissions), or 401.
//
// FIX: this endpoint previously returned only the user, so after any page
// reload the client lost the permissions it got at login and every view fell
// back to the hardcoded role defaults — making RBAC role edits look
// "not effective". The effective permissions now always travel with /me.
import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { ROLE_PERMISSIONS } from '@/lib/constants'

export async function GET() {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    // Effective permissions: DB Role row overrides defaults (same rule as
    // requirePermission), otherwise fall back to the built-in role map.
    let permissions: string[] | null = null
    try {
      const dbRole = await db.role.findUnique({ where: { name: user.role } })
      if (dbRole) {
        try { permissions = JSON.parse(dbRole.permissions) as string[] } catch { }
      }
    } catch { }
    if (permissions === null) {
      permissions = ROLE_PERMISSIONS[user.role] || []
    }

    return NextResponse.json({ data: user, permissions })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}
