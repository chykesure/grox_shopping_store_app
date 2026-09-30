// GET /api/audit/anomalies
// Detects 7 anomaly classes:
//   1. ZERO_SALES          — days with no sales in last 30 days
//   2. HIGH_DISCOUNT       — sales with discount > 25% of subtotal
//   3. AFTER_HOURS         — sales between 22:00 and 06:00
//   4. HIGH_RETURNS        — days with > 5 returns or refund > 100,000
//   5. LARGE_ADJUSTMENTS   — ledger entries with type ADJUSTMENT and qty > 50
//   6. LARGE_JOURNALS      — journal entries with total > 1,000,000
//   7. HIGH_RETURN_RATE    — cashiers with return-rate > 15%
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, mapErr } from '@/lib/api'

interface Anomaly {
  id: string
  rule: string
  severity: 'LOW' | 'MEDIUM' | 'HIGH'
  title: string
  description: string
  reference?: string
  amount?: number
  actor?: string | null
  detectedAt: string
  meta?: Record<string, unknown>
}

export async function GET(_req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.AUDIT_VIEW)
    const anomalies: Anomaly[] = []

    // Time bounds
    const now = new Date()
    const last30 = new Date(now)
    last30.setDate(now.getDate() - 30)
    const last7 = new Date(now)
    last7.setDate(now.getDate() - 7)

    // ---------- 1. ZERO_SALES — days with zero sales in last 30 days
    const sales30 = await db.sale.findMany({
      where: { createdAt: { gte: last30 } },
      select: { createdAt: true, total: true },
    })
    const salesByDay = new Map<string, number>()
    for (const s of sales30) {
      const key = s.createdAt.toISOString().slice(0, 10)
      salesByDay.set(key, (salesByDay.get(key) || 0) + 1)
    }
    for (let i = 0; i < 30; i++) {
      const d = new Date(now)
      d.setDate(now.getDate() - i)
      const key = d.toISOString().slice(0, 10)
      if ((salesByDay.get(key) || 0) === 0) {
        anomalies.push({
          id: `zero-sales-${key}`,
          rule: 'ZERO_SALES',
          severity: 'MEDIUM',
          title: 'No sales recorded',
          description: `No sales transactions recorded on ${key}.`,
          reference: key,
          detectedAt: new Date().toISOString(),
          meta: { date: key },
        })
      }
    }

    // ---------- 2. HIGH_DISCOUNT — sales where discount > 25% of subtotal
    const highDiscountSales = await db.sale.findMany({
      where: { createdAt: { gte: last30 } },
      select: { id: true, invoiceNumber: true, subtotal: true, discount: true, cashierName: true, createdAt: true },
      take: 500,
    })
    for (const s of highDiscountSales) {
      if (s.subtotal > 0 && s.discount / s.subtotal > 0.25) {
        anomalies.push({
          id: `high-disc-${s.id}`,
          rule: 'HIGH_DISCOUNT',
          severity: 'MEDIUM',
          title: 'High discount sale',
          description: `Sale ${s.invoiceNumber} had a discount of ${((s.discount / s.subtotal) * 100).toFixed(1)}% (${s.discount.toFixed(2)} off ${s.subtotal.toFixed(2)}).`,
          reference: s.invoiceNumber,
          amount: s.discount,
          actor: s.cashierName,
          detectedAt: s.createdAt.toISOString(),
          meta: { subtotal: s.subtotal, discount: s.discount, pct: s.discount / s.subtotal },
        })
      }
    }

    // ---------- 3. AFTER_HOURS — sales between 22:00 and 06:00
    const recentSales = await db.sale.findMany({
      where: { createdAt: { gte: last30 } },
      select: { id: true, invoiceNumber: true, total: true, cashierName: true, createdAt: true },
      take: 1000,
    })
    for (const s of recentSales) {
      const h = s.createdAt.getHours()
      if (h >= 22 || h < 6) {
        anomalies.push({
          id: `after-hours-${s.id}`,
          rule: 'AFTER_HOURS',
          severity: 'LOW',
          title: 'After-hours sale',
          description: `Sale ${s.invoiceNumber} processed at ${s.createdAt.toLocaleTimeString()} (${h.toString().padStart(2, '0')}:00 hour).`,
          reference: s.invoiceNumber,
          amount: s.total,
          actor: s.cashierName,
          detectedAt: s.createdAt.toISOString(),
          meta: { hour: h, time: s.createdAt.toLocaleTimeString() },
        })
      }
    }

    // ---------- 4. HIGH_RETURNS — days with > 5 returns OR refund > 100,000
    const returns30 = await db.salesReturn.findMany({
      where: { createdAt: { gte: last30 } },
      select: { id: true, invoiceNumber: true, totalRefund: true, processedByName: true, reason: true, createdAt: true },
    })
    const returnsByDay = new Map<string, { count: number; total: number }>()
    for (const r of returns30) {
      const key = r.createdAt.toISOString().slice(0, 10)
      const cur = returnsByDay.get(key) || { count: 0, total: 0 }
      cur.count++
      cur.total += r.totalRefund
      returnsByDay.set(key, cur)
    }
    for (const [day, agg] of returns30.length > 0 ? Array.from(returnsByDay.entries()) : []) {
      if (agg.count > 5 || agg.total > 100_000) {
        anomalies.push({
          id: `high-returns-${day}`,
          rule: 'HIGH_RETURNS',
          severity: 'HIGH',
          title: 'High return activity',
          description: `${agg.count} returns processed on ${day} totalling ${agg.total.toFixed(2)}.`,
          reference: day,
          amount: agg.total,
          detectedAt: new Date(day).toISOString(),
          meta: { day, count: agg.count, total: agg.total },
        })
      }
    }

    // ---------- 5. LARGE_ADJUSTMENTS — ledger ADJUSTMENT entries with qty > 50
    const bigAdjustments = await db.ledgerEntry.findMany({
      where: { type: 'ADJUSTMENT', createdAt: { gte: last30 } },
      select: { id: true, productName: true, sku: true, quantityIn: true, quantityOut: true, recordedByName: true, referenceNumber: true, createdAt: true },
      take: 500,
    })
    for (const a of bigAdjustments) {
      const qty = Math.max(a.quantityIn, a.quantityOut)
      if (qty > 50) {
        anomalies.push({
          id: `large-adj-${a.id}`,
          rule: 'LARGE_ADJUSTMENTS',
          severity: 'HIGH',
          title: 'Large stock adjustment',
          description: `Adjustment of ${qty} units on ${a.productName} (${a.sku}).`,
          reference: a.referenceNumber || a.id,
          amount: qty,
          actor: a.recordedByName,
          detectedAt: a.createdAt.toISOString(),
          meta: { qtyIn: a.quantityIn, qtyOut: a.quantityOut, product: a.productName, sku: a.sku },
        })
      }
    }

    // ---------- 6. LARGE_JOURNALS — journal entries with total > 1,000,000
    const bigJournals = await db.journalEntry.findMany({
      where: { createdAt: { gte: last30 }, totalDebit: { gt: 1_000_000 } },
      select: { id: true, entryNumber: true, totalDebit: true, totalCredit: true, description: true, postedByName: true, createdAt: true },
    })
    for (const j of bigJournals) {
      anomalies.push({
        id: `large-journal-${j.id}`,
        rule: 'LARGE_JOURNALS',
        severity: 'HIGH',
        title: 'Large journal entry',
        description: `Journal ${j.entryNumber} posted for ${j.totalDebit.toFixed(2)} (${j.description || 'no description'}).`,
        reference: j.entryNumber,
        amount: j.totalDebit,
        actor: j.postedByName,
        detectedAt: j.createdAt.toISOString(),
        meta: { debit: j.totalDebit, credit: j.totalCredit, description: j.description },
      })
    }

    // ---------- 7. HIGH_RETURN_RATE — cashiers with return-rate > 15%
    // Get sales grouped by cashier
    const cashierSales = new Map<string, { sales: number; returns: number; refund: number }>()
    for (const s of recentSales) {
      const key = s.cashierName || 'Unknown'
      const cur = cashierSales.get(key) || { sales: 0, returns: 0, refund: 0 }
      cur.sales++
      cashierSales.set(key, cur)
    }
    for (const r of returns30) {
      const key = r.processedByName || 'Unknown'
      const cur = cashierSales.get(key) || { sales: 0, returns: 0, refund: 0 }
      cur.returns++
      cur.refund += r.totalRefund
      cashierSales.set(key, cur)
    }
    for (const [cashier, agg] of cashierSales.entries()) {
      if (agg.sales === 0) continue
      const rate = agg.returns / agg.sales
      if (rate > 0.15) {
        anomalies.push({
          id: `high-rr-${cashier.replace(/\s+/g, '_')}`,
          rule: 'HIGH_RETURN_RATE',
          severity: 'HIGH',
          title: 'High return-rate cashier',
          description: `Cashier ${cashier} has a return rate of ${(rate * 100).toFixed(1)}% (${agg.returns} returns on ${agg.sales} sales).`,
          actor: cashier,
          amount: agg.refund,
          detectedAt: new Date().toISOString(),
          meta: { cashier, sales: agg.sales, returns: agg.returns, refund: agg.refund, rate },
        })
      }
    }

    // Sort by severity (HIGH first), then by detectedAt desc
    const severityRank = { HIGH: 0, MEDIUM: 1, LOW: 2 }
    anomalies.sort((a, b) => {
      const s = severityRank[a.severity] - severityRank[b.severity]
      if (s !== 0) return s
      return new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime()
    })

    const byRule: Record<string, number> = {}
    for (const a of anomalies) byRule[a.rule] = (byRule[a.rule] || 0) + 1

    return ok({
      anomalies,
      summary: {
        total: anomalies.length,
        byRule,
        bySeverity: {
          HIGH: anomalies.filter(a => a.severity === 'HIGH').length,
          MEDIUM: anomalies.filter(a => a.severity === 'MEDIUM').length,
          LOW: anomalies.filter(a => a.severity === 'LOW').length,
        },
      },
    })
  } catch (e) {
    return mapErr(e)
  }
}
