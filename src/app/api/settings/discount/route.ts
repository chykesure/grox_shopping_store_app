// GET  /api/settings/discount — get current discount settings
// PUT  /api/settings/discount — update discount settings (admin only)
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requirePermission } from '@/lib/auth'
import { PERMISSIONS } from '@/lib/constants'
import { mapErr, toNumber } from '@/lib/api'

const COMPANY_ID = 'company-singleton'

export async function GET() {
  try {
    const company = await db.company.findUnique({ where: { id: COMPANY_ID } })
    if (!company) {
      return NextResponse.json({
        data: { enabled: false, rate: 0 }
      })
    }
    return NextResponse.json({
      data: {
        enabled: company.discountEnabled,
        rate: company.discountRate,
      }
    })
  } catch (e) {
    return mapErr(e)
  }
}

export async function PUT(req: NextRequest) {
  try {
    await requirePermission(PERMISSIONS.COMPANY_SETTINGS)
    const body = await req.json()

    const enabled = Boolean(body.enabled)
    const rate = Math.max(0, Math.min(100, toNumber(body.rate)))

    const company = await db.company.upsert({
      where: { id: COMPANY_ID },
      update: { discountEnabled: enabled, discountRate: rate },
      create: {
        id: COMPANY_ID,
        name: 'GROX SHOPPING STORE',
        discountEnabled: enabled,
        discountRate: rate,
      },
    })

    return NextResponse.json({
      data: {
        enabled: company.discountEnabled,
        rate: company.discountRate,
      }
    })
  } catch (e) {
    return mapErr(e)
  }
}