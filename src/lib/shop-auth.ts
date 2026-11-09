// Customer auth — separate from staff auth
// Uses scrypt (same as staff) but different cookie name
import { scryptSync, randomBytes } from 'crypto'
import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'
import { db } from '@/lib/db'

const CUSTOMER_COOKIE = 'grox_customer_session'
const SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

function getSecret(): string {
  return process.env.AUTH_SECRET || process.env.JWT_SECRET || 'grox-dev-secret'
}

function encodeSecret(secret: string): Uint8Array {
  return new TextEncoder().encode(secret)
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    if (!stored || !stored.startsWith('scrypt:')) return false
    const [, salt, hash] = stored.split(':')
    const testHash = scryptSync(password, salt, 64).toString('hex')
    if (testHash.length !== hash.length) return false
    let diff = 0
    for (let i = 0; i < testHash.length; i++) {
      diff |= testHash.charCodeAt(i) ^ hash.charCodeAt(i)
    }
    return diff === 0
  } catch {
    return false
  }
}

export async function createCustomerToken(payload: { customerId: string; phone: string }): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(encodeSecret(getSecret()))
}

export async function setCustomerCookie(token: string) {
  const cookieStore = await cookies()
  cookieStore.set(CUSTOMER_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  })
}

export async function clearCustomerCookie() {
  const cookieStore = await cookies()
  cookieStore.delete(CUSTOMER_COOKIE)
}

export async function getCustomerToken(): Promise<string | undefined> {
  const cookieStore = await cookies()
  return cookieStore.get(CUSTOMER_COOKIE)?.value
}

export async function getCurrentCustomer() {
  try {
    const token = await getCustomerToken()
    if (!token) return null
    const { payload } = await jwtVerify(token, encodeSecret(getSecret()))
    const customer = await db.customer.findUnique({
      where: { id: payload.customerId as string },
    })
    if (!customer || !customer.passwordHash) return null
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      address: customer.address,
      city: customer.city,
    }
  } catch {
    return null
  }
}