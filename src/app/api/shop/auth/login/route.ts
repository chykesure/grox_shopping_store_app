// Customer login — reads password from the passwordHash column
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { SignJWT } from 'jose'

const SHOP_JWT_SECRET = process.env.AUTH_SECRET || 'dev-secret'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const phone = (body.phone as string)?.trim()
    const password = (body.password as string)?.trim()

    if (!phone || !password) {
      return NextResponse.json({ error: 'Phone and password are required' }, { status: 400 })
    }

    const customer = await db.customer.findUnique({ where: { phone } })
    if (!customer || !customer.passwordHash) {
      return NextResponse.json({ error: 'Invalid phone or password' }, { status: 401 })
    }

    // Read hash from the passwordHash column (not notes)
    const storedHash = customer.passwordHash
    if (!storedHash.startsWith('scrypt:')) {
      return NextResponse.json({ error: 'Account not properly set up. Please register again.' }, { status: 401 })
    }

    const [, salt, hash] = storedHash.split(':')

    // Verify password
    const { scryptSync } = await import('crypto')
    const testHash = scryptSync(password, salt, 64).toString('hex')

    if (testHash !== hash) {
      return NextResponse.json({ error: 'Invalid phone or password' }, { status: 401 })
    }

    // Create JWT token
    const token = await new SignJWT({ customerId: customer.id, name: customer.name })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('30d')
      .sign(new TextEncoder().encode(SHOP_JWT_SECRET))

    return NextResponse.json({
      token,
      customer: { id: customer.id, name: customer.name, phone: customer.phone },
    })
  } catch (e) {
    console.error('[shop/auth/login]', e)
    return NextResponse.json({ error: 'Failed to login' }, { status: 500 })
  }
}