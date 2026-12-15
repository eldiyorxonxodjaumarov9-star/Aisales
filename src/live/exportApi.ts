import { getApiBase } from '../config/appMode'
import { ApiError, ensureCsrf, getCsrfToken } from './api'

export type LiveExportDataset = 'leads' | 'sales' | 'sellers' | 'calls'
export type LiveExportFormat = 'csv' | 'xlsx' | 'pdf'

export type LiveExportBody = {
  dataset: LiveExportDataset
  format: LiveExportFormat
  q?: string
  status?: string
  source?: string
  seller?: string
  archived?: boolean
  sort?: string
  dir?: 'asc' | 'desc'
  from?: string
  to?: string
}

export type LiveExportResult = {
  blob: Blob
  filename: string
  total: number
  rows: number
}

/** Download export binary from API (no public temp URL). */
export async function downloadExport(body: LiveExportBody): Promise<LiveExportResult> {
  await ensureCsrf()
  const headers: Record<string, string> = {
    accept: '*/*',
    'content-type': 'application/json',
  }
  const csrf = getCsrfToken()
  if (csrf) headers['x-csrf-token'] = csrf

  let res: Response
  try {
    res = await fetch(`${getApiBase()}/exports`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Serverga ulanib bo‘lmadi. API ishlayotganini tekshiring.')
  }

  if (!res.ok) {
    const text = await res.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
    const payload = data as { error?: { code?: string; message?: string } }
    throw new ApiError(
      res.status,
      payload.error?.code ?? 'HTTP_ERROR',
      payload.error?.message ?? `Eksport xatosi (${res.status})`,
      data,
    )
  }

  const cd = res.headers.get('content-disposition') || ''
  const match = /filename="([^"]+)"/i.exec(cd)
  const filename = match?.[1] ?? `export.${body.format}`
  const total = Number(res.headers.get('x-export-total') ?? 0)
  const rows = Number(res.headers.get('x-export-rows') ?? 0)
  const blob = await res.blob()
  return { blob, filename, total, rows }
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
