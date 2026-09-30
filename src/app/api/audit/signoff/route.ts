// GET  /api/audit/signoff       — list all sign-offs
// POST /api/audit/signoff       — create a period sign-off (with confirmation)
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toDate, toNumber } from '@/lib/api'

function serialize(s: {
  id: string
  period: string
  periodLabel: string
  periodStart: Date
  periodEnd: Date
  status: string
  summary: string | null
  transactionCount: number
  totalValue: number
  anomalyCount: number
  auditorId: string | null
  auditorName: string | null
  signedAt: Date
  createdAt: Date
}) {
  return {
    id: s.id,
    period: s.period,
    periodLabel: s.periodLabel,
    periodStart: s.periodStart.toISOString(),
    periodEnd: s.periodEnd.toISOString(),
    status: s.status,
    summary: s.summary,
    transactionCount: s.transactionCount,
    totalValue: s.totalValue,
    anomalyCount: s.anomalyCount,
    auditorId: s.auditorId,
    auditorName: s.auditorName,
    signedAt: s.signedAt.toISOString(),
    createdAt: s.createdAt.toISOString(),
  }
}

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.AUDIT_VIEW)
    const signoffs = await db.auditSignoff.findMany({
      orderBy: { periodStart: 'desc' },
    })
    return ok(signoffs.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.AUDIT_SIGNOFF)
    const body = await req.json().catch(() => ({}))
    const period = (body.period as string | undefined)?.trim()           // e.g. '2025-01'
    const periodLabel = (body.periodLabel as string | undefined)?.trim()
    const summary = (body.summary as string | undefined)?.trim() || null
    if (!period || !/^\d{4}-\d{2}$/.test(period)) {
      return fail('period must be in YYYY-MM format', 400)
    }
    if (!periodLabel) return fail('periodLabel is required (e.g. "January 2025")', 400)

    const periodStart = toDate(body.periodStart) || new Date(`${period}-01T00:00:00`)
    const periodEnd = toDate(body.periodEnd) || (() => {
      const d = new Date(periodStart)
      d.setMonth(d.getMonth() + 1)
      d.setDate(0)
      d.setHours(23, 59, 59, 999)
      return d
    })()

    // Confirm there's no existing sign-off for this period
    const existing = await db.auditSignoff.findUnique({ where: { period } })
    if (existing) return fail(`Period ${period} has already been signed off`, 400)

    // Compute summary metrics for the period
    const range = { gte: periodStart, lte: periodEnd }
    const [sales, purchases, returns, journals, payroll, assetLogs] = await Promise.all([
      db.sale.count({ where: { createdAt: range } }),
      db.purchase.count({ where: { createdAt: range } }),
      db.salesReturn.count({ where: { createdAt: range } }),
      db.journalEntry.count({ where: { createdAt: range } }),
      db.payrollRecord.count({ where: { paidDate: range } }),
      db.assetLog.count({ where: { createdAt: range } }),
    ])
    const txnCount = sales + purchases + returns + journals + payroll + assetLogs

    const salesAgg = await db.sale.aggregate({
      where: { createdAt: range },
      _sum: { total: true },
    })
    const totalValue = toNumber(salesAgg._sum.total)

    // Approximate anomaly count using a few common rules
    let anomalyCount = 0
    try {
      const highDiscountSales = await db.sale.count({
        where: { createdAt: range, discount: { gt: 0 } },
      })
      anomalyCount += highDiscountSales
      const bigAdjustments = await db.ledgerEntry.count({
        where: { type: 'ADJUSTMENT', createdAt: range, OR: [{ quantityIn: { gt: 50 } }, { quantityOut: { gt: 50 } }] } as any,
      })
      anomalyCount += bigAdjustments
      const bigJournals = await db.journalEntry.count({
        where: { createdAt: range, totalDebit: { gt: 1_000_000 } },
      })
      anomalyCount += bigJournals
    } catch {
      // ignore — best-effort metric
    }

    const signoff = await db.auditSignoff.create({
      data: {
        period,
        periodLabel,
        periodStart,
        periodEnd,
        status: 'SIGNED_OFF',
        summary,
        transactionCount: txnCount,
        totalValue,
        anomalyCount,
        auditorId: user.id,
        auditorName: user.username,
        signedAt: new Date(),
      },
    })
    return created(serialize(signoff))
  } catch (e) {
    return mapErr(e)
  }
}
