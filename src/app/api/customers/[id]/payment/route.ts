// POST /api/customers/[id]/payment
// Body: { amount, method, reference?, note? }
// Decrement Customer.currentBalance (clamped at 0) and append CustomerLedgerEntry PAYMENT
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toNumber } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const user = await requirePermission(PERMISSIONS.CUSTOMERS_PAYMENT)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const amount = toNumber(body.amount)
    if (!(amount > 0)) return fail('Payment amount must be greater than 0', 400)

    const method = (body.method as string | undefined)?.trim() || 'CASH'
    const reference = (body.reference as string | undefined)?.trim() || method
    const note = (body.note as string | undefined)?.trim() || null

    const result = await db.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({ where: { id } })
      if (!customer) throw new Error('Customer not found')

      // Reduce their outstanding balance (clamped at 0)
      const newBalance = Math.max(0, customer.currentBalance - amount)

      const [updated, entry] = await Promise.all([
        tx.customer.update({
          where: { id },
          data: { currentBalance: newBalance },
        }),
        tx.customerLedgerEntry.create({
          data: {
            customerId: customer.id,
            customerName: customer.name,
            type: 'PAYMENT',
            description: note || `Payment received via ${method}`,
            reference,
            debit: 0,
            credit: amount,
            balanceAfter: newBalance,
            recordedById: user.id,
            recordedByName: user.username,
          },
        }),
      ])

      return { customer: updated, entry }
    })

    return ok({
      id: result.entry.id,
      customerId: result.entry.customerId,
      type: result.entry.type,
      amount,
      method,
      reference: result.entry.reference,
      balanceAfter: result.entry.balanceAfter,
      createdAt: result.entry.createdAt.toISOString(),
      currentBalance: result.customer.currentBalance,
    })
  } catch (e) {
    return mapErr(e)
  }
}
