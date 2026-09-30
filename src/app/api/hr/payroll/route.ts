// GET  /api/hr/payroll       — list payroll records (filter by ?period=YYYY-MM)
// POST /api/hr/payroll       — run payroll for a period (creates PayrollRecord per active user)
//   body: { period: 'YYYY-MM' }
//   Atomically creates PayrollRecord rows for every active staff user that doesn't yet
//   have a record for that period.
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr } from '@/lib/api'

const STAFF_ROLES = ['CASHIER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN']

function serialize(p: {
  id: string
  employeeId: string
  employeeName: string
  employeeNo: string
  payPeriod: string
  basicSalary: number
  allowances: number
  deductions: number
  netPay: number
  status: string
  paidDate: Date
  processedById: string | null
  processedByName: string | null
  createdAt: Date
}) {
  return {
    id: p.id,
    employeeId: p.employeeId,
    employeeName: p.employeeName,
    employeeNo: p.employeeNo,
    payPeriod: p.payPeriod,
    basicSalary: p.basicSalary,
    allowances: p.allowances,
    deductions: p.deductions,
    netPay: p.netPay,
    status: p.status,
    paidDate: p.paidDate.toISOString(),
    processedById: p.processedById,
    processedByName: p.processedByName,
    createdAt: p.createdAt.toISOString(),
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { searchParams } = new URL(req.url)
    const period = searchParams.get('period')?.trim() || ''

    const where: { payPeriod?: string } = {}
    if (period) where.payPeriod = period

    const records = await db.payrollRecord.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 1000,
    })
    return ok(records.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.ERP_HR)
    const body = await req.json().catch(() => ({}))
    const period = (body.period as string | undefined)?.trim()
    if (!period || !/^\d{4}-\d{2}$/.test(period)) {
      return fail('Period must be in YYYY-MM format (e.g. 2025-01)', 400)
    }

    // Get all active staff
    const staff = await db.user.findMany({
      where: { role: { in: STAFF_ROLES }, status: 'ACTIVE' },
    })
    if (staff.length === 0) return fail('No active staff found', 400)

    // Find which ones already have payroll for this period
    const existing = await db.payrollRecord.findMany({
      where: { payPeriod: period },
      select: { employeeId: true },
    })
    const doneSet = new Set(existing.map(e => e.employeeId))
    const toCreate = staff.filter(s => !doneSet.has(s.id))

    if (toCreate.length === 0) {
      return fail(`Payroll for ${period} has already been run for all active staff`, 400)
    }

    const result = await db.$transaction(async (tx) => {
      const created = await Promise.all(toCreate.map(s => {
        const empName = s.fullName || s.username
        const empNo = `EMP-${s.id.slice(-6).toUpperCase()}`
        const basic = s.basicSalary || 0
        const allow = s.allowances || 0
        const deduct = s.deductions || 0
        const net = basic + allow - deduct
        return tx.payrollRecord.create({
          data: {
            employeeId: s.id,
            employeeName: empName,
            employeeNo: empNo,
            payPeriod: period,
            basicSalary: basic,
            allowances: allow,
            deductions: deduct,
            netPay: net,
            status: 'PAID',
            paidDate: new Date(),
            processedById: user.id,
            processedByName: user.username,
          },
        })
      }))
      return created
    })

    return created({
      period,
      processed: result.length,
      skipped: doneSet.size,
      records: result.map(serialize),
    })
  } catch (e) {
    return mapErr(e)
  }
}
