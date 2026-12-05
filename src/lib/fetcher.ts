// Grox Supermarket — client-side API fetcher with specific error messages
'use client'

import { toast } from 'sonner'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

interface FetchOptions extends RequestInit {
  query?: Record<string, string | number | boolean | undefined | null>
  silentError?: boolean
}

function buildUrl(path: string, query?: FetchOptions['query']): string {
  if (!query) return path
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') {
      params.append(k, String(v))
    }
  }
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

// Convert error to a user-friendly message
function getErrorMessage(error: unknown, status: number): string {
  // Network errors (no response at all)
  if (status === 0) {
    return 'Network connection failed. Please check your internet and try again.'
  }

  // Connection pool exhaustion
  const raw = String((error as Error)?.message || '')
  if (raw.includes('EMAXCONNSESSION') || raw.includes('max clients reached')) {
    return 'Database is busy. Please wait 5 seconds and try again.'
  }
  if (raw.includes('Timed out') || raw.includes('timeout')) {
    return 'Request timed out. The server may be busy — please try again.'
  }
  if (raw.includes('fetch') && raw.includes('failed')) {
    return 'Cannot reach the server. Please check your internet connection.'
  }

  // Auth errors
  if (status === 401) return 'Your session has expired. Please log in again.'
  if (status === 403) return 'You do not have permission to do this.'

  // Server errors
  if (status === 500) return 'Server error. Our team has been notified — please try again.'
  if (status === 502 || status === 503) return 'Server is temporarily unavailable. Please try again in a moment.'
  if (status === 504) return 'Request timed out on the server. Please try again.'

  // Rate limiting
  if (status === 429) return 'Too many requests. Please slow down and try again.'

  // Default
  return raw || 'Request failed. Please try again.'
}

export async function apiFetch<T = any>(
  path: string,
  opts: FetchOptions = {}
): Promise<T> {
  const { query, silentError, headers, ...rest } = opts
  const url = buildUrl(path, query)

  let res: Response
  try {
    res = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(headers || {}),
      },
      ...rest,
    })
  } catch (networkError) {
    // Network-level failure (no internet, server unreachable, CORS, etc.)
    const msg = 'Network connection failed. Please check your internet and try again.'
    if (!silentError) {
      toast.error(msg, { duration: 5000 })
    }
    throw new ApiError(msg, 0)
  }

  const isJson = res.headers.get('content-type')?.includes('application/json')
  const body = isJson ? await res.json().catch(() => ({})) : {}

  if (!res.ok) {
    let message: string

    // Check for Prisma connection errors in the response body
    const rawError = typeof body === 'object' && body !== null ? String((body as any).error || '') : ''

    if (rawError.includes('EMAXCONNSESSION') || rawError.includes('max clients reached')) {
      message = 'Database connection limit reached. Please wait 5 seconds and try again.'
    } else if (rawError.includes('Timed out') || rawError.includes('timeout')) {
      message = 'Request timed out. Please try again.'
    } else if (rawError.includes('fetch') && rawError.includes('failed')) {
      message = 'Cannot reach the server. Check your internet connection.'
    } else if (res.status === 401) {
      message = 'Your session has expired. Please log in again.'
    } else if (res.status === 403) {
      message = 'You do not have permission to do this.'
    } else if (res.status === 500) {
      message = 'Server error. Please try again in a moment.'
    } else if (res.status === 502 || res.status === 503) {
      message = 'Server temporarily unavailable. Please try again.'
    } else if (res.status === 429) {
      message = 'Too many requests. Please slow down.'
    } else {
      message = rawError || res.statusText || 'Request failed'
    }

    if (res.status === 401) {
      throw new ApiError('Unauthenticated', 401)
    }
    if (res.status === 403 && silentError) {
      throw new ApiError(message, 403)
    }

    if (!silentError) {
      toast.error(message, { duration: 4000 })
    }
    throw new ApiError(message, res.status)
  }

  // Unwrap the { data: ... } envelope
  return (body && typeof body === 'object' && 'data' in body
    ? (body as any).data
    : body) as T
}

export const api = {
  get: <T = any>(path: string, opts?: FetchOptions) =>
    apiFetch<T>(path, { ...opts, method: 'GET' }),

  post: <T = any>(path: string, body?: any, opts?: FetchOptions) =>
    apiFetch<T>(path, {
      ...opts,
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  put: <T = any>(path: string, body?: any, opts?: FetchOptions) =>
    apiFetch<T>(path, {
      ...opts,
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  delete: <T = any>(path: string, opts?: FetchOptions) =>
    apiFetch<T>(path, { ...opts, method: 'DELETE' }),
}