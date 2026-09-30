// GET /api/customers/[id]/ledger — CustomerLedgerEntry list with running balance
// Supports ?startDate, ?endDate, ?type=
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toDate, dateRange } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.CUSTOMERS_LEDGER_VIEW)
    const { id } = await params
    const { searchParams } = new URL(req.url)
    const type = searchParams.get('type') || undefined
    const start = toDate(searchParams.get('startDate'))
    const end = toDate(searchParams.get('endDate'))

    const customer = await db.customer.findUnique({ where: { id } })
    if (!customer) return fail('Customer not found', 404)

    const where: Record<string, unknown> = { customerId: id }
    if (type) where.type = type
    const dr = dateRange(start, end)
    if (dr) where.createdAt = dr

    const entries = await db.customerLedgerEntry.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      take: 10000,
    })

    // Compute a running balance forward — useful for the UI's "balance after each entry"
    // The balanceAfter column already does this, but we re-derive in case any entries
    // were filtered out by date range.
    let running = customer.openingBalance
    const withRunning = entries.map((e) => {
      running += (e.debit - e.credit)
      return {
        id: e.id,
        customerId: e.customerId,
        customerName: e.customerName,
        type: e.type,
        description: e.description,
        reference: e.reference,
        referenceId: e.referenceId,
        debit: e.debit,
        credit: e.credit,
        balanceAfter: e.balanceAfter,
        runningBalance: running,
        recordedById: e.recordedById,
        recordedByName: e.recordedByName,
        createdAt: e.createdAt.toISOString(),
      }
    })

    return ok({
      currentBalance: customer.currentBalance,
      entries: withRunning,
    })
  } catch (e) {
    return mapErr(e)
  }
}
