// POST /api/shop/auth/login — customer login
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { verifyPassword, createCustomerToken, setCustomerCookie } from '@/lib/shop-auth'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const phone = body.phone?.trim()
    const password = body.password

    if (!phone || !password) {
      return NextResponse.json({ error: 'Phone and password are required' }, { status: 400 })
    }

    const customer = await db.customer.findUnique({ where: { phone } })
    if (!customer || !customer.passwordHash) {
      return NextResponse.json({ error: 'No account found with this phone number. Please create an account.' }, { status: 401 })
    }

    if (!verifyPassword(password, customer.passwordHash)) {
      return NextResponse.json({ error: 'Incorrect password' }, { status: 401 })
    }

    const token = await createCustomerToken({ customerId: customer.id, phone })
    await setCustomerCookie(token)

    return NextResponse.json({ data: { id: customer.id, name: customer.name, phone: customer.phone, address: customer.address } })
  } catch (e) {
    console.error('[shop/login]', e)
    return NextResponse.json({ error: 'Login failed' }, { status: 500 })
  }
}