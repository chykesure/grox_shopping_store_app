// GET  /api/hr/departments      — list departments
// POST /api/hr/departments      — create department
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr } from '@/lib/api'

function serialize(d: {
  id: string
  name: string
  description: string | null
  headName: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    headName: d.headName,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  }
}

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const departments = await db.department.findMany({
      orderBy: { name: 'asc' },
    })
    // Attach employee counts
    const withCounts = await Promise.all(
      departments.map(async (d) => {
        const employeeCount = await db.user.count({
          where: { department: d.name, status: 'ACTIVE' },
        })
        return { ...serialize(d), employeeCount }
      })
    )
    return ok(withCounts)
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_HR)
    const body = await req.json().catch(() => ({}))
    const name = (body.name as string | undefined)?.trim()
    if (!name) return fail('Department name is required', 400)
    const description = (body.description as string | undefined)?.trim() || null
    const headName = (body.headName as string | undefined)?.trim() || null

    const dept = await db.department.create({
      data: { name, description, headName },
    })
    return created(serialize(dept))
  } catch (e) {
    return mapErr(e)
  }
}
