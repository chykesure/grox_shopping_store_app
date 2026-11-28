// Customer registration — stores password in the passwordHash column
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { SignJWT } from 'jose'

const SHOP_JWT_SECRET = process.env.AUTH_SECRET || 'dev-secret'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const name = (body.name as string)?.trim()
    const phone = (body.phone as string)?.trim()
    const password = (body.password as string)?.trim()

    if (!name || !phone || !password) {
      return NextResponse.json({ error: 'Name, phone, and password are required' }, { status: 400 })
    }

    // Check if customer already exists
    const existing = await db.customer.findUnique({ where: { phone } })
    if (existing) {
      return NextResponse.json({ error: 'A customer with this phone number already exists' }, { status: 409 })
    }

    // Hash password using scrypt — store in the passwordHash column
    const { scryptSync, randomBytes } = await import('crypto')
    const salt = randomBytes(16).toString('hex')
    const hash = scryptSync(password, salt, 64).toString('hex')
    const passwordHash = `scrypt:${salt}:${hash}`

    const customer = await db.customer.create({
      data: {
        name,
        phone,
        email: body.email?.trim() || null,
        address: body.address?.trim() || null,
        passwordHash,  // ← Store in the dedicated column, NOT in notes
      },
    })

    // Create JWT token
    const token = await new SignJWT({ customerId: customer.id, name: customer.name })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('30d')
      .sign(new TextEncoder().encode(SHOP_JWT_SECRET))

    return NextResponse.json({
      token,
      customer: { id: customer.id, name: customer.name, phone: customer.phone },
    }, { status: 201 })
  } catch (e) {
    console.error('[shop/auth/register]', e)
    return NextResponse.json({ error: 'Failed to create account' }, { status: 500 })
  }
}