// GET    /api/accounts/[id]   — fetch single account
// PUT    /api/accounts/[id]   — update account (cannot edit system accounts' code/type)
// DELETE /api/accounts/[id]   — delete non-system account
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toNumber } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

function serialize(a: {
  id: string
  code: string
  name: string
  type: string
  subtype: string | null
  openingBalance: number
  currentBalance: number
  isActive: boolean
  isSystem: boolean
  description: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: a.id,
    code: a.code,
    name: a.name,
    type: a.type,
    subtype: a.subtype,
    openingBalance: a.openingBalance,
    currentBalance: a.currentBalance,
    isActive: a.isActive,
    isSystem: a.isSystem,
    description: a.description,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_ACCOUNTS)
    const { id } = await params
    const account = await db.account.findUnique({ where: { id } })
    if (!account) return fail('Account not found', 404)
    return ok(serialize(account))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_ACCOUNTS)
    const { id } = await params
    const existing = await db.account.findUnique({ where: { id } })
    if (!existing) return fail('Account not found', 404)
    if (existing.isSystem) return fail('System accounts cannot be edited', 400)

    const body = await req.json().catch(() => ({}))
    const data: Record<string, unknown> = {}
    if (typeof body.code === 'string' && body.code.trim()) data.code = body.code.trim()
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (typeof body.type === 'string' && body.type.trim()) data.type = body.type.trim().toUpperCase()
    if (body.subtype !== undefined) data.subtype = (body.subtype as string | null)?.trim() || null
    if (body.openingBalance !== undefined) {
      const newOpening = toNumber(body.openingBalance)
      data.openingBalance = newOpening
      // Keep current delta (transactions posted since opening)
      data.currentBalance = existing.currentBalance - existing.openingBalance + newOpening
    }
    if (typeof body.description === 'string') data.description = body.description.trim() || null
    if (body.isActive !== undefined) data.isActive = !!body.isActive

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.account.update({ where: { id }, data })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_ACCOUNTS)
    const { id } = await params
    const existing = await db.account.findUnique({ where: { id } })
    if (!existing) return fail('Account not found', 404)
    if (existing.isSystem) return fail('System accounts cannot be deleted', 400)

    await db.account.delete({ where: { id } })
    return ok({ deleted: true })
  } catch (e) {
    return mapErr(e)
  }
}
