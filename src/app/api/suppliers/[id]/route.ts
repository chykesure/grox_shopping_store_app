// GET    /api/suppliers/[id]
// PUT    /api/suppliers/[id]
// DELETE /api/suppliers/[id] (soft delete)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

function serialize(s: {
  id: string
  name: string
  email: string | null
  phone: string | null
  address: string | null
  openingBalance: number
  currentBalance: number
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: s.id,
    name: s.name,
    email: s.email,
    phone: s.phone,
    address: s.address,
    openingBalance: s.openingBalance,
    currentBalance: s.currentBalance,
    isActive: s.isActive,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.SUPPLIERS_VIEW)
    const { id } = await params
    const supplier = await db.supplier.findUnique({ where: { id } })
    if (!supplier) return fail('Supplier not found', 404)
    return ok(serialize(supplier))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.SUPPLIERS_MANAGE)
    const { id } = await params
    const body = await req.json().catch(() => ({}))

    const data: Record<string, unknown> = {}
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (body.email !== undefined) data.email = (body.email as string | null)?.trim() || null
    if (body.phone !== undefined) data.phone = (body.phone as string | null)?.trim() || null
    if (body.address !== undefined) data.address = (body.address as string | null)?.trim() || null
    if (body.isActive !== undefined) data.isActive = !!body.isActive

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.supplier.update({ where: { id }, data })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.SUPPLIERS_MANAGE)
    const { id } = await params
    await db.supplier.update({ where: { id }, data: { isActive: false } })
    return ok({ deactivated: true })
  } catch (e) {
    return mapErr(e)
  }
}
