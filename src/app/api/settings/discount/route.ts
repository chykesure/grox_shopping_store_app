// GET  /api/settings/discount — returns current discount settings
// POST /api/settings/discount — updates discount settings (ADMIN only)
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'

export async function GET() {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    let company = await db.company.findFirst()
    if (!company) {
      company = await db.company.create({ data: { name: 'Grox Supermarket' } })
    }

    return NextResponse.json({
      enabled: company.discountEnabled,
      rate: company.discountRate,
    })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Only admins can change discount settings' }, { status: 403 })
    }

    const body = await req.json()
    const enabled = Boolean(body.enabled)
    const rate = Math.max(0, Math.min(100, Number(body.rate) || 0))

    let company = await db.company.findFirst()
    if (!company) {
      company = await db.company.create({ data: { name: 'Grox Supermarket' } })
    }

    const updated = await db.company.update({
      where: { id: company.id },
      data: { discountEnabled: enabled, discountRate: rate },
    })

    return NextResponse.json({
      enabled: updated.discountEnabled,
      rate: updated.discountRate,
    })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}