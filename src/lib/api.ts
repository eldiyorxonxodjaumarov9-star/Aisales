/**
 * Live-mode HTTP client. Not used in demo mode.
 * - Cookies are sent with every request (HttpOnly session cookie set by the API).
 * - State-changing requests carry the CSRF token from the readable `salesai_csrf` cookie in `X-CSRF-Token`.
 * - Every failure becomes an ApiError with a kind, so pages can show an exact state instead of fake data.
 */

export const API_BASE = (import.meta.env.VITE_API_BASE ?? '/api').replace(/\/$/, '')
export const CSRF_COOKIE = 'salesai_csrf'
export const CSRF_HEADER = 'X-CSRF-Token'
const DEFAULT_TIMEOUT_MS = 15000

export type ApiErrorKind = 'network' | 'timeout' | 'http' | 'parse' | 'aborted'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status: number | null
  readonly code: string | null
  readonly details: unknown

  constructor(kind: ApiErrorKind, message: string, opts: { status?: number | null; code?: string | null; details?: unknown } = {}) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = opts.status ?? null
    this.code = opts.code ?? null
    this.details = opts.details
  }

  /** The server could not be reached at all (no backend, proxy target down, offline, timeout). */
  get isUnreachable() {
    return this.kind === 'network' || this.kind === 'timeout' || (this.kind === 'http' && (this.status === 502 || this.status === 504))
  }
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const hit = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null
}

export interface RequestOptions {
  body?: unknown
  query?: Record<string, string | number | boolean | null | undefined>
  timeoutMs?: number
  signal?: AbortSignal
  headers?: Record<string, string>
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

function buildUrl(path: string, query?: RequestOptions['query']) {
  const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`
  if (!query) return url
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
  const s = qs.toString()
  return s ? `${url}?${s}` : url
}

export async function request<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<T> {
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const onAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onAbort, { once: true })

  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET') {
    const csrf = readCookie(CSRF_COOKIE)
    if (csrf) headers[CSRF_HEADER] = csrf
  }

  let res: Response
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      credentials: 'include',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: ctrl.signal,
    })
  } catch (e) {
    if (timedOut) throw new ApiError('timeout', 'Server javob bermadi (vaqt tugadi)')
    if (opts.signal?.aborted) throw new ApiError('aborted', 'So‘rov bekor qilindi')
    throw new ApiError('network', 'Serverga ulanib bo‘lmadi', { details: e })
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }

  const text = await res.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      if (res.ok) throw new ApiError('parse', 'Server javobi noto‘g‘ri formatda', { status: res.status })
    }
  }

  if (!res.ok) {
    const body = (data ?? {}) as { code?: string; message?: string; error?: string }
    throw new ApiError('http', body.message ?? body.error ?? `Server xatosi (${res.status})`, { status: res.status, code: body.code ?? null, details: data })
  }
  return data as T
}

export const api = {
  get: <T>(path: string, opts?: Omit<RequestOptions, 'body'>) => request<T>('GET', path, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, { ...opts, body }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PATCH', path, { ...opts, body }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, { ...opts, body }),
  del: <T>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, opts),
}

export type ServerHealth = { ok: true } | { ok: false; error: ApiError }

/** `GET /health/ready` — 200 only when the API and its database are up. */
export async function checkServer(signal?: AbortSignal): Promise<ServerHealth> {
  try {
    await api.get('/health/ready', { timeoutMs: 5000, signal })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof ApiError ? e : new ApiError('network', 'Serverga ulanib bo‘lmadi', { details: e }) }
  }
}

/** POST that returns a file (server exports). Resolves to the blob and the server's filename. */
export async function downloadFile(path: string, body: unknown, timeoutMs = 60000): Promise<{ blob: Blob; filename: string; rows: number }> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const csrf = readCookie(CSRF_COOKIE)
  if (csrf) headers[CSRF_HEADER] = csrf
  let res: Response
  try {
    res = await fetch(buildUrl(path), { method: 'POST', headers, credentials: 'include', body: JSON.stringify(body), signal: ctrl.signal })
  } catch (e) {
    throw new ApiError(ctrl.signal.aborted ? 'timeout' : 'network', ctrl.signal.aborted ? 'Server javob bermadi (vaqt tugadi)' : 'Serverga ulanib bo‘lmadi', { details: e })
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    let data: { code?: string; message?: string } = {}
    try {
      data = await res.json()
    } catch {
      /* not JSON */
    }
    throw new ApiError('http', data.message ?? `Server xatosi (${res.status})`, { status: res.status, code: data.code ?? null, details: data })
  }
  const cd = res.headers.get('Content-Disposition') ?? ''
  const filename = /filename="([^"]+)"/.exec(cd)?.[1] ?? 'salesai-export'
  return { blob: await res.blob(), filename, rows: Number(res.headers.get('X-Export-Rows') ?? 0) }
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
