// Get current customer from JWT token
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { jwtVerify } from 'jose'

const SHOP_JWT_SECRET = process.env.AUTH_SECRET || 'dev-secret'

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    const token = authHeader.substring(7)
    const { payload } = await jwtVerify(token, new TextEncoder().encode(SHOP_JWT_SECRET))

    const customer = await db.customer.findUnique({
      where: { id: payload.customerId as string },
      select: {
        id: true, name: true, phone: true, email: true, address: true,
        currentBalance: true, loyaltyPoints: true, tier: true,
      },
    })

    if (!customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }

    return NextResponse.json({ data: customer })
  } catch {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }
}