// GET  /api/company — singleton Company doc (returns defaults if none exists)
// PUT  /api/company — upsert the singleton
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS, DEFAULT_STORE } from '@/lib/constants'
import { ok, fail, mapErr, toNumber } from '@/lib/api'

const SINGLETON_ID = 'company-singleton'

function serialize(c: {
  id: string
  name: string
  address: string | null
  phone: string | null
  email: string | null
  logo: string | null
  currency: string
  currencySymbol: string
  taxRate: number
  receiptFooter: string | null
  discountEnabled: boolean
  discountRate: number
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: c.id,
    name: c.name,
    address: c.address,
    phone: c.phone,
    email: c.email,
    logo: c.logo,
    currency: c.currency,
    currencySymbol: c.currencySymbol,
    taxRate: c.taxRate,
    receiptFooter: c.receiptFooter,
    discountEnabled: c.discountEnabled,
    discountRate: c.discountRate,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }
}

export async function GET() {
  try {
    await requirePermission(PERMISSIONS.COMPANY_SETTINGS)
    const company = await db.company.findUnique({ where: { id: SINGLETON_ID } })
    if (!company) {
      return ok({
        id: SINGLETON_ID,
        ...DEFAULT_STORE,
        logo: null,
        taxRate: 0,
        discountEnabled: false,
        discountRate: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    }
    return ok(serialize(company))
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.COMPANY_SETTINGS)
    const body = await req.json().catch(() => ({}))

    const data: Record<string, unknown> = {}
    if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim()
    if (body.address !== undefined) data.address = (body.address as string | null)?.trim() || null
    if (body.phone !== undefined) data.phone = (body.phone as string | null)?.trim() || null
    if (body.email !== undefined) data.email = (body.email as string | null)?.trim() || null
    if (body.logo !== undefined) data.logo = body.logo || null
    if (typeof body.currency === 'string' && body.currency.trim()) data.currency = body.currency.trim()
    if (typeof body.currencySymbol === 'string' && body.currencySymbol.trim()) data.currencySymbol = body.currencySymbol.trim()
    if (body.taxRate !== undefined) data.taxRate = Math.max(0, Math.min(1, toNumber(body.taxRate)))
    if (body.receiptFooter !== undefined) data.receiptFooter = (body.receiptFooter as string | null)?.trim() || null
    if (body.discountEnabled !== undefined) data.discountEnabled = Boolean(body.discountEnabled)
    if (body.discountRate !== undefined) data.discountRate = Math.max(0, Math.min(100, toNumber(body.discountRate)))

    if (Object.keys(data).length === 0) return fail('No fields to update', 400)

    const upserted = await db.company.upsert({
      where: { id: SINGLETON_ID },
      update: data,
      create: {
        id: SINGLETON_ID,
        name: (data.name as string) || DEFAULT_STORE.name,
        address: (data.address as string | null) ?? null,
        phone: (data.phone as string | null) ?? null,
        email: (data.email as string | null) ?? null,
        logo: (data.logo as string | null) ?? null,
        currency: (data.currency as string) || DEFAULT_STORE.currency,
        currencySymbol: (data.currencySymbol as string) || DEFAULT_STORE.currencySymbol,
        taxRate: typeof data.taxRate === 'number' ? data.taxRate : 0,
        receiptFooter: (data.receiptFooter as string | null) ?? null,
        discountEnabled: typeof data.discountEnabled === 'boolean' ? data.discountEnabled : false,
        discountRate: typeof data.discountRate === 'number' ? data.discountRate : 0,
      },
    })

    return ok(serialize(upserted))
  } catch (e) {
    return mapErr(e)
  }
}