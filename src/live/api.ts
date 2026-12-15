import { getApiBase } from '../config/appMode'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly body: unknown

  constructor(status: number, code: string, message: string, body?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.body = body
  }
}

let csrfToken: string | null = null

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')}=([^;]*)`))
  return match ? decodeURIComponent(match[1]!) : null
}

export function getCsrfToken(): string | null {
  return csrfToken || readCookie('salesai_csrf')
}

export function setCsrfToken(token: string | null) {
  csrfToken = token
}

type ApiOptions = {
  method?: string
  body?: unknown
  csrf?: boolean
}

export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    accept: 'application/json',
  }
  const method = opts.method ?? (opts.body ? 'POST' : 'GET')
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  if (opts.csrf !== false && method !== 'GET' && method !== 'HEAD') {
    const token = getCsrfToken()
    if (token) headers['x-csrf-token'] = token
  }

  let res: Response
  try {
    res = await fetch(`${getApiBase()}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Serverga ulanib bo‘lmadi. API ishlayotganini tekshiring.')
  }

  const text = await res.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }

  if (!res.ok) {
    const payload = data as { error?: { code?: string; message?: string } | string; code?: string; message?: string }
    const nested = typeof payload.error === 'object' && payload.error ? payload.error : null
    const code = nested?.code ?? payload.code ?? 'HTTP_ERROR'
    const message =
      nested?.message ??
      (typeof payload.error === 'string' ? payload.error : null) ??
      payload.message ??
      `So‘rov xatosi (${res.status})`
    throw new ApiError(res.status, code, message, data)
  }

  if (data && typeof data === 'object' && 'csrfToken' in data && typeof (data as { csrfToken: unknown }).csrfToken === 'string') {
    setCsrfToken((data as { csrfToken: string }).csrfToken)
  }

  return data as T
}

export async function ensureCsrf(): Promise<string> {
  const existing = getCsrfToken()
  if (existing) return existing
  const res = await api<{ csrfToken: string }>('/auth/csrf', { method: 'GET', csrf: false })
  setCsrfToken(res.csrfToken)
  return res.csrfToken
}

export type LiveRole = 'admin' | 'seller'

export type LiveSession = {
  user: { id: string; email: string; name: string; mustChangePassword?: boolean }
  company: { id: string; name: string; slug: string }
  role: LiveRole
  membershipId?: string
  mustChangePassword?: boolean
}

export type CompanyChoice = {
  id: string
  name: string
  slug: string
  role: LiveRole
}
