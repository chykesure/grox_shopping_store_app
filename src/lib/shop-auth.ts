// Customer auth helpers for the online shop
// Reads JWT from Authorization header and verifies it
import { NextRequest } from 'next/server'
import { jwtVerify } from 'jose'
import { db } from '@/lib/db'

const SHOP_JWT_SECRET = process.env.AUTH_SECRET || 'dev-secret'

export interface ShopCustomer {
  id: string
  name: string
  phone: string
  email: string | null
}

/**
 * Get the current customer from the request's Authorization header.
 * Returns null if not authenticated.
 * 
 * Usage in API routes:
 *   const customer = await getCurrentCustomer()
 *   if (!customer) return NextResponse.json({ error: 'Please login' }, { status: 401 })
 */
export async function getCurrentCustomer(): Promise<ShopCustomer | null> {
  try {
    // Try to get token from Authorization header
    const authHeader = typeof Request !== 'undefined'
      ? null // Will use headers() in Next.js context
      : null

    // In Next.js API routes, we get headers from the request
    // This function is called from route handlers that pass req
    // We'll use a different approach — see getCurrentCustomerFromRequest below
    return null
  } catch {
    return null
  }
}

/**
 * Get the current customer from a NextRequest object.
 * Use this in API route handlers:
 *   const customer = await getCurrentCustomerFromRequest(req)
 */
export async function getCurrentCustomerFromRequest(req: NextRequest): Promise<ShopCustomer | null> {
  try {
    const authHeader = req.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return null
    }

    const token = authHeader.substring(7)
    const { payload } = await jwtVerify(token, new TextEncoder().encode(SHOP_JWT_SECRET))

    const customer = await db.customer.findUnique({
      where: { id: payload.customerId as string },
      select: { id: true, name: true, phone: true, email: true },
    })

    if (!customer) return null

    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
    }
  } catch {
    return null
  }
}