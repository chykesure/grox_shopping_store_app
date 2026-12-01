// Grox Supermarket — API helpers
// Tiny utilities shared by every route handler so we never repeat ourselves.
import { NextResponse } from 'next/server'
import type { SafeUser } from '@/lib/types'

/** Standard success response: 200 with `{ data }` */
export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status })
}

/** Created response: 201 with `{ data }` */
export function created<T>(data: T) {
  return NextResponse.json({ data }, { status: 201 })
}

/** Error response with the right HTTP code */
export function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

/**
 * Run an async handler with the standard try/catch + auth-error mapping.
 * Centralises the error contract:
 *   - "UNAUTHENTICATED" -> 401
 *   - "FORBIDDEN"        -> 403
 *   - other Error        -> 400 with message (or 500 on truly unexpected throws)
 */
export function withHandler<T>(
  fn: (user: SafeUser) => Promise<NextResponse<T>>
) {
  return async () => {
    try {
      const { requireUser } = await import('@/lib/auth')
      const user = await requireUser()
      return await fn(user)
    } catch (e) {
      return mapError(e)
    }
  }
}

/**
 * Variant that does NOT require authentication (e.g. login, public dashboard).
 */
export function withPublicHandler<T>(fn: () => Promise<NextResponse<T>>) {
  return async () => {
    try {
      return await fn()
    } catch (e) {
      return mapError(e)
    }
  }
}

/** Public alias so route files can keep imports tidy. */
export const mapErr = mapError

function mapError(e: unknown) {
  const msg = (e as Error).message || 'Internal server error'
  if (msg === 'UNAUTHENTICATED') return fail('Authentication required', 401)
  if (msg === 'FORBIDDEN') return fail('You do not have permission to do that', 403)
  // Prisma unique constraint (P2002) — most common conflict (dup email/sku/phone)
  if ((e as { code?: string }).code === 'P2002') {
    return fail('A record with that unique value already exists', 409)
  }
  // Prisma not found
  if ((e as { code?: string }).code === 'P2025') {
    return fail('Record not found', 404)
  }
  // Heuristic: messages that look like bad-input validation (start with a verb)
  if (
    msg.startsWith('Missing') ||
    msg.startsWith('Invalid') ||
    msg.startsWith('Insufficient') ||
    msg.startsWith('Product') ||
    msg.startsWith('Customer') ||
    msg.startsWith('Supplier') ||
    msg.startsWith('Sale') ||
    msg.startsWith('Category') ||
    msg.startsWith('Cannot')
  ) {
    return fail(msg, 400)
  }
  console.error('[api] unhandled error:', e)
  return fail(msg, 500)
}

/** Coerce an arbitrary input to a finite Number, falling back to `fallback`. */
export function toNumber(v: unknown, fallback = 0): number {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : fallback
}

/** Coerce to int. */
export function toInt(v: unknown, fallback = 0): number {
  const n = toNumber(v, fallback)
  return Math.trunc(n)
}

/** Convert any input (ISO string or YYYY-MM-DD) into a Date, or undefined. */
export function toDate(v: unknown): Date | undefined {
  if (!v) return undefined
  if (v instanceof Date) return v
  if (typeof v !== 'string' && typeof v !== 'number') return undefined
  // Date-only strings (YYYY-MM-DD) mean LOCAL midnight. new Date('YYYY-MM-DD')
  // parses them as UTC midnight, which shifts day boundaries by the UTC offset
  // (e.g. +1h in Lagos UTC+1) — "today" would then miss sales from 00:00 to
  // 00:59 local and swallow the first hour of the next day.
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const [y, m, d] = v.split('-').map(Number)
    const local = new Date(y, m - 1, d)
    return Number.isNaN(local.getTime()) ? undefined : local
  }
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? undefined : d
}

/** Get the start of today (00:00:00) in local time. */
export function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/** Get the end of today (23:59:59.999) in local time. */
export function endOfToday(): Date {
  const d = new Date()
  d.setHours(23, 59, 59, 999)
  return d
}

/** Build a Prisma where-clause for createdAt between start & end. */
export function dateRange(start?: Date, end?: Date): { gte?: Date; lte?: Date } | undefined {
  if (!start && !end) return undefined
  const clause: { gte?: Date; lte?: Date } = {}
  if (start) clause.gte = start
  if (end) {
    // For end dates passed as YYYY-MM-DD, extend to end-of-day
    const e = new Date(end)
    if (e.getHours() === 0 && e.getMinutes() === 0 && e.getSeconds() === 0) {
      e.setHours(23, 59, 59, 999)
    }
    clause.lte = e
  }
  return clause
}

/** Date as YYYY-MM-DD (local). */
export function toYMD(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
