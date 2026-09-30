// GET  /api/hr/employees       — list employees (from User table; role IN CASHIER/MANAGER/ADMIN/SUPER_ADMIN)
// POST /api/hr/employees       — create a new employee record (registers a User)
//
// Employees ARE users — they share the User table. We expose them here as "employees"
// with the HR fields (fullName, phone, department, designation, hireDate, salary).
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber, toDate } from '@/lib/api'
import { hashPassword } from '@/lib/auth'
import { randomBytes } from 'crypto'

const STAFF_ROLES = ['CASHIER', 'MANAGER', 'ADMIN', 'SUPER_ADMIN']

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

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const { searchParams } = new URL(req.url)
    const search = searchParams.get('search')?.trim() || ''
    const dept = searchParams.get('department')?.trim() || ''
    const role = searchParams.get('role')?.trim().toUpperCase() || ''

    const where: { OR?: Array<Record<string, unknown>>; role?: { in: string[] }; department?: string; status?: string } = {
      role: { in: STAFF_ROLES },
    }
    if (search) {
      where.OR = [
        { fullName: { contains: search } },
        { email: { contains: search } },
        { username: { contains: search } },
        { phone: { contains: search } },
      ]
    }
    if (dept) where.department = dept
    if (role && STAFF_ROLES.includes(role)) {
      where.role = { in: [role] }
    }

    const users = await db.user.findMany({
      where: where as any,
      orderBy: { fullName: 'asc' },
    })
    return ok(users.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const body = await req.json().catch(() => ({}))
    const email = (body.email as string | undefined)?.trim()
    const username = (body.username as string | undefined)?.trim() || email?.split('@')[0] || ''
    if (!email || !username) return fail('Email and username are required', 400)

    const role = ((body.role as string | undefined) || 'CASHIER').toString().toUpperCase()
    if (!STAFF_ROLES.includes(role)) return fail(`Role must be one of ${STAFF_ROLES.join(', ')}`, 400)

    // Default password — random; force change on first login
    const password = (body.password as string | undefined)?.trim() || randomBytes(4).toString('hex')

    const user = await db.user.create({
      data: {
        email,
        username,
        passwordHash: hashPassword(password),
        role,
        status: 'ACTIVE',
        forcePasswordChange: true,
        fullName: (body.fullName as string | undefined)?.trim() || null,
        phone: (body.phone as string | undefined)?.trim() || null,
        department: (body.department as string | undefined)?.trim() || null,
        designation: (body.designation as string | undefined)?.trim() || null,
        hireDate: toDate(body.hireDate) || null,
        basicSalary: toNumber(body.basicSalary),
        allowances: toNumber(body.allowances),
        deductions: toNumber(body.deductions),
        bankName: (body.bankName as string | undefined)?.trim() || null,
        bankAccount: (body.bankAccount as string | undefined)?.trim() || null,
        nextOfKin: (body.nextOfKin as string | undefined)?.trim() || null,
        nextOfKinPhone: (body.nextOfKinPhone as string | undefined)?.trim() || null,
      },
    })
    return created(serialize(user))
  } catch (e) {
    return mapErr(e)
  }
}
