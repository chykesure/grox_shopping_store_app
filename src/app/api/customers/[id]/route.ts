// GET    /api/customers/[id]
// PUT    /api/customers/[id]
// DELETE /api/customers/[id]  (soft delete — isActive=false)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toNumber } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

function serialize(c: {
  id: string
  name: string
  phone: string
  email: string | null
  address: string | null
  openingBalance: number
  currentBalance: number
  creditLimit: number
  loyaltyPoints: number
  tier: string
  isActive: boolean
  notes: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    address: c.address,
    openingBalance: c.openingBalance,
    currentBalance: c.currentBalance,
    creditLimit: c.creditLimit,
    loyaltyPoints: c.loyaltyPoints,
    tier: c.tier,
    isActive: c.isActive,
    notes: c.notes,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.CUSTOMERS_VIEW)
    const { id } = await params
    const customer = await db.customer.findUnique({ where: { id } })
    if (!customer) return fail('Customer not found', 404)
    return ok(serialize(customer))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.CUSTOMERS_MANAGE)
    const { id } = await params
    const body = await req.json().catch(() => ({}))

    const data: Record<string, unknown> = {}
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (typeof body.phone === 'string' && body.phone.trim()) data.phone = body.phone.trim()
    if (body.email !== undefined) data.email = (body.email as string | null)?.trim() || null
    if (body.address !== undefined) data.address = (body.address as string | null)?.trim() || null
    if (body.creditLimit !== undefined) data.creditLimit = toNumber(body.creditLimit)
    if (body.loyaltyPoints !== undefined) data.loyaltyPoints = Math.trunc(toNumber(body.loyaltyPoints))
    if (typeof body.tier === 'string') data.tier = body.tier
    if (body.notes !== undefined) data.notes = (body.notes as string | null) || null
    if (body.isActive !== undefined) data.isActive = !!body.isActive

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.customer.update({ where: { id }, data })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.CUSTOMERS_MANAGE)
    const { id } = await params
    // Soft delete — preserves ledger integrity
    await db.customer.update({ where: { id }, data: { isActive: false } })
    return ok({ deactivated: true })
  } catch (e) {
    return mapErr(e)
  }
}
