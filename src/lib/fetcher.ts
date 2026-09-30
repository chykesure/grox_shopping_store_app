// Grox Supermarket — client-side API fetcher
// Handles: auth, JSON envelope ({ data } / { error }), error toast, redirects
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
  // Skip the automatic toast on error (for cases where the caller handles it)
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

export async function apiFetch<T = any>(
  path: string,
  opts: FetchOptions = {}
): Promise<T> {
  const { query, silentError, headers, ...rest } = opts
  const url = buildUrl(path, query)

  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(headers || {}),
    },
    ...rest,
  })

  const isJson = res.headers.get('content-type')?.includes('application/json')
  const body = isJson ? await res.json().catch(() => ({})) : {}

  if (!res.ok) {
    const message =
      (body && typeof body === 'object' && 'error' in body
        ? String((body as any).error)
        : res.statusText) || 'Request failed'

    // On 401: never auto-redirect. The AuthProvider handles this — it catches
    // the error and sets user=null + loading=false, which triggers the LoginView.
    // Auto-redirecting here caused an infinite reload loop because /api/auth/me
    // returns 401 on every fresh page load before login.
    if (res.status === 401) {
      throw new ApiError('Unauthenticated', 401)
    }

    // 403 Forbidden — caller decides what to do (some pages show a "no permission" state)
    if (res.status === 403 && silentError) {
      throw new ApiError(message, 403)
    }

    if (!silentError) {
      toast.error(message)
    }
    throw new ApiError(message, res.status)
  }

  // Unwrap the { data: ... } envelope
  return (body && typeof body === 'object' && 'data' in body
    ? (body as any).data
    : body) as T
}

// Convenience methods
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
