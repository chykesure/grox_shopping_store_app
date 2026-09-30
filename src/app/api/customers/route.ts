// GET  /api/customers — list (supports ?search=)
// POST /api/customers — create (with optional opening balance -> CustomerLedgerEntry OPENING)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber } from '@/lib/api'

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

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.CUSTOMERS_VIEW)
    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search')?.trim() || ''

    const where: { OR?: Array<Record<string, unknown>> } = {}
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
      ]
    }

    const customers = await db.customer.findMany({
      where: where.OR ? where : undefined,
      orderBy: { name: 'asc' },
    })
    return ok(customers.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.CUSTOMERS_MANAGE)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    const phone = (body.phone as string | undefined)?.trim()
    if (!name || !phone) return fail('Customer name and phone are required', 400)

    const email = (body.email as string | undefined)?.trim() || null
    const address = (body.address as string | undefined)?.trim() || null
    const openingBalance = toNumber(body.openingBalance)
    const creditLimit = toNumber(body.creditLimit)
    const notes = (body.notes as string | undefined)?.trim() || null

    const customer = await db.$transaction(async (tx) => {
      const c = await tx.customer.create({
        data: {
          name,
          phone,
          email,
          address,
          openingBalance,
          currentBalance: openingBalance, // live balance starts at opening
          creditLimit,
          notes,
        },
      })

      if (openingBalance > 0) {
        await tx.customerLedgerEntry.create({
          data: {
            customerId: c.id,
            customerName: c.name,
            type: 'OPENING',
            description: 'Opening balance',
            debit: openingBalance,
            credit: 0,
            balanceAfter: openingBalance,
            recordedById: user.id,
            recordedByName: user.username,
          },
        })
      }

      return c
    })

    return created(serialize(customer))
  } catch (e) {
    return mapErr(e)
  }
}
