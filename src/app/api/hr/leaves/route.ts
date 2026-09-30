// GET  /api/hr/leaves       — list leave requests (filter by ?status=)
// POST /api/hr/leaves       — submit a leave request
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toDate, toNumber } from '@/lib/api'

function serialize(l: {
  id: string
  employeeId: string
  employeeName: string
  leaveType: string
  startDate: Date
  endDate: Date
  days: number
  reason: string | null
  status: string
  createdAt: Date
}) {
  return {
    id: l.id,
    employeeId: l.employeeId,
    employeeName: l.employeeName,
    leaveType: l.leaveType,
    startDate: l.startDate.toISOString(),
    endDate: l.endDate.toISOString(),
    days: l.days,
    reason: l.reason,
    status: l.status,
    createdAt: l.createdAt.toISOString(),
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status')?.trim().toUpperCase() || ''

    const where: { status?: string } = {}
    if (status && ['PENDING', 'APPROVED', 'REJECTED'].includes(status)) {
      where.status = status
    }

    const leaves = await db.leaveRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    return ok(leaves.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePermission(PERMISSIONS.ERP_HR)
    const body = await req.json().catch(() => ({}))
    const employeeId = (body.employeeId as string | undefined)?.trim()
    const employeeName = (body.employeeName as string | undefined)?.trim()
    const leaveType = (body.leaveType as string | undefined)?.trim().toUpperCase()
    const startDate = toDate(body.startDate)
    const endDate = toDate(body.endDate)
    const reason = (body.reason as string | undefined)?.trim() || null

    if (!employeeId || !employeeName) return fail('employeeId and employeeName are required', 400)
    if (!leaveType) return fail('leaveType is required', 400)
    if (!startDate || !endDate) return fail('startDate and endDate are required', 400)
    if (endDate < startDate) return fail('endDate must be on or after startDate', 400)

    const days = toNumber(body.days) || Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1)

    const leave = await db.leaveRequest.create({
      data: {
        employeeId,
        employeeName,
        leaveType,
        startDate,
        endDate,
        days,
        reason,
        status: 'PENDING',
      },
    })

    // record who submitted via user, if employeeId matches the user
    void user
    return created(serialize(leave))
  } catch (e) {
    return mapErr(e)
  }
}
