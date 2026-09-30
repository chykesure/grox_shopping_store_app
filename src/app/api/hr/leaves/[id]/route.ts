// PUT /api/hr/leaves/[id]   — approve or reject a leave request
//   body: { status: 'APPROVED' | 'REJECTED' }
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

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

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const status = (body.status as string | undefined)?.trim().toUpperCase()
    if (!status || !['APPROVED', 'REJECTED'].includes(status)) {
      return fail('status must be APPROVED or REJECTED', 400)
    }
    const existing = await db.leaveRequest.findUnique({ where: { id } })
    if (!existing) return fail('Leave request not found', 404)
    if (existing.status !== 'PENDING') {
      return fail(`Leave request has already been ${existing.status.toLowerCase()}`, 400)
    }
    const updated = await db.leaveRequest.update({
      where: { id },
      data: { status },
    })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}
