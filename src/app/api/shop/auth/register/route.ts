// POST /api/shop/auth/register — customer creates account
import { NextResponse, type NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { hashPassword, createCustomerToken, setCustomerCookie } from '@/lib/shop-auth'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const name = body.name?.trim()
    const phone = body.phone?.trim()
    const address = body.address?.trim()
    const password = body.password

    if (!name || !phone || !address || !password) {
      return NextResponse.json({ error: 'Name, phone, address, and password are required' }, { status: 400 })
    }
    if (password.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 })
    }

    // Check if phone already exists
    const existing = await db.customer.findUnique({ where: { phone } })
    if (existing) {
      if (existing.passwordHash) {
        return NextResponse.json({ error: 'An account with this phone number already exists. Please login.' }, { status: 409 })
      }
      // In-store customer without password — upgrade to online account
      const updated = await db.customer.update({
        where: { id: existing.id },
        data: {
          name,
          address,
          passwordHash: hashPassword(password),
        },
      })
      const token = await createCustomerToken({ customerId: updated.id, phone })
      await setCustomerCookie(token)
      return NextResponse.json({ data: { id: updated.id, name: updated.name, phone: updated.phone } })
    }

    // Create new customer
    const customer = await db.customer.create({
      data: {
        name,
        phone,
        address,
        passwordHash: hashPassword(password),
      },
    })

    const token = await createCustomerToken({ customerId: customer.id, phone })
    await setCustomerCookie(token)

    return NextResponse.json({ data: { id: customer.id, name: customer.name, phone: customer.phone } })
  } catch (e) {
    console.error('[shop/register]', e)
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 })
  }
}