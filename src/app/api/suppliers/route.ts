// GET  /api/suppliers — list (supports ?search=)
// POST /api/suppliers — create (with optional opening balance)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber } from '@/lib/api'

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

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.SUPPLIERS_VIEW)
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

    const suppliers = await db.supplier.findMany({
      where: where.OR ? where : undefined,
      orderBy: { name: 'asc' },
    })
    return ok(suppliers.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.SUPPLIERS_MANAGE)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    if (!name) return fail('Supplier name is required', 400)

    const email = (body.email as string | undefined)?.trim() || null
    const phone = (body.phone as string | undefined)?.trim() || null
    const address = (body.address as string | undefined)?.trim() || null
    const openingBalance = toNumber(body.openingBalance)

    const supplier = await db.$transaction(async (tx) => {
      const s = await tx.supplier.create({
        data: {
          name,
          email,
          phone,
          address,
          openingBalance,
          currentBalance: openingBalance,
        },
      })

      if (openingBalance > 0) {
        await tx.supplierLedgerEntry.create({
          data: {
            supplierId: s.id,
            supplierName: s.name,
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

      return s
    })

    return created(serialize(supplier))
  } catch (e) {
    return mapErr(e)
  }
}
