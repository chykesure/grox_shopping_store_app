// GET  /api/accounts        — list accounts (with ?type= filter & ?search=)
// POST /api/accounts        — create account
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { ok, created, fail, mapErr, toNumber } from '@/lib/api'

const VALID_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']

function serialize(a: {
  id: string
  code: string
  name: string
  type: string
  subtype: string | null
  openingBalance: number
  currentBalance: number
  isActive: boolean
  isSystem: boolean
  description: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: a.id,
    code: a.code,
    name: a.name,
    type: a.type,
    subtype: a.subtype,
    openingBalance: a.openingBalance,
    currentBalance: a.currentBalance,
    isActive: a.isActive,
    isSystem: a.isSystem,
    description: a.description,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_ACCOUNTS)
    const { searchParams } = new URL(req.url)
    const type = searchParams.get('type')?.trim().toUpperCase() || ''
    const search = searchParams.get('search')?.trim() || ''

    const where: { type?: string; OR?: Array<Record<string, unknown>> } = {}
    if (type && VALID_TYPES.includes(type)) where.type = type
    if (search) {
      where.OR = [
        { code: { contains: search } },
        { name: { contains: search } },
      ]
    }

    const accounts = await db.account.findMany({
      where: where.OR || where.type ? where : undefined,
      orderBy: [{ type: 'asc' }, { code: 'asc' }],
    })
    return ok(accounts.map(serialize))
  } catch (e) {
    return mapErr(e)
  }
}

export async function POST(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.ERP_ACCOUNTS)
    const body = await req.json().catch(() => ({}))
    const code = (body.code as string | undefined)?.trim()
    const name = (body.name as string | undefined)?.trim()
    const type = (body.type as string | undefined)?.trim().toUpperCase()

    if (!code) return fail('Account code is required', 400)
    if (!name) return fail('Account name is required', 400)
    if (!type || !VALID_TYPES.includes(type)) {
      return fail(`Account type must be one of: ${VALID_TYPES.join(', ')}`, 400)
    }

    const subtype = (body.subtype as string | undefined)?.trim() || null
    const openingBalance = toNumber(body.openingBalance)
    const description = (body.description as string | undefined)?.trim() || null

    const account = await db.account.create({
      data: {
        code,
        name,
        type,
        subtype,
        openingBalance,
        currentBalance: openingBalance,
        description,
      },
    })
    return created(serialize(account))
  } catch (e) {
    return mapErr(e)
  }
}
