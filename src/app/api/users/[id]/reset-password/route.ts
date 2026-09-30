// PUT /api/users/[id]/reset-password — body { password, forcePasswordChange }
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission, hashPassword } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.USERS_MANAGE)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const password = (body.password as string | undefined)?.trim()
    if (!password || password.length < 4) {
      return fail('Password must be at least 4 characters', 400)
    }
    const forcePasswordChange = body.forcePasswordChange === true

    const updated = await db.user.update({
      where: { id },
      data: {
        passwordHash: hashPassword(password),
        forcePasswordChange,
      },
    })

    return ok({
      id: updated.id,
      forcePasswordChange: updated.forcePasswordChange,
    })
  } catch (e) {
    return mapErr(e)
  }
}
