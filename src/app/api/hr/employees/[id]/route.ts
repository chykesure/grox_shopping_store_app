// GET  /api/hr/employees/[id]  — fetch single employee
// PUT  /api/hr/employees/[id]  — update employee HR fields
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, fail, mapErr, toNumber, toDate } from '@/lib/api'

interface Params { params: Promise<{ id: string }> }

function serialize(u: {
  id: string
  email: string
  username: string
  role: string
  status: string
  fullName: string | null
  phone: string | null
  department: string | null
  designation: string | null
  hireDate: Date | null
  basicSalary: number
  allowances: number
  deductions: number
  bankName: string | null
  bankAccount: string | null
  nextOfKin: string | null
  nextOfKinPhone: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    role: u.role,
    status: u.status,
    fullName: u.fullName,
    phone: u.phone,
    department: u.department,
    designation: u.designation,
    hireDate: u.hireDate ? u.hireDate.toISOString() : null,
    basicSalary: u.basicSalary,
    allowances: u.allowances,
    deductions: u.deductions,
    bankName: u.bankName,
    bankAccount: u.bankAccount,
    nextOfKin: u.nextOfKin,
    nextOfKinPhone: u.nextOfKinPhone,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  }
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { id } = await params
    const u = await db.user.findUnique({ where: { id } })
    if (!u) return fail('Employee not found', 404)
    return ok(serialize(u))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { id } = await params
    const body = await req.json().catch(() => ({}))

    const data: Record<string, unknown> = {}
    if (typeof body.fullName === 'string') data.fullName = body.fullName.trim() || null
    if (typeof body.phone === 'string') data.phone = body.phone.trim() || null
    if (typeof body.department === 'string') data.department = body.department.trim() || null
    if (typeof body.designation === 'string') data.designation = body.designation.trim() || null
    if (body.hireDate !== undefined) data.hireDate = toDate(body.hireDate) || null
    if (body.basicSalary !== undefined) data.basicSalary = toNumber(body.basicSalary)
    if (body.allowances !== undefined) data.allowances = toNumber(body.allowances)
    if (body.deductions !== undefined) data.deductions = toNumber(body.deductions)
    if (typeof body.bankName === 'string') data.bankName = body.bankName.trim() || null
    if (typeof body.bankAccount === 'string') data.bankAccount = body.bankAccount.trim() || null
    if (typeof body.nextOfKin === 'string') data.nextOfKin = body.nextOfKin.trim() || null
    if (typeof body.nextOfKinPhone === 'string') data.nextOfKinPhone = body.nextOfKinPhone.trim() || null
    if (typeof body.status === 'string') data.status = body.status
    if (typeof body.role === 'string') data.role = body.role.toUpperCase()

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)
    const updated = await db.user.update({ where: { id }, data })
    return ok(serialize(updated))
  } catch (e) {
    return mapErr(e)
  }
}
