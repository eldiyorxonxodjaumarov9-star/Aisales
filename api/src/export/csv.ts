import type { ExportTable } from './types.js'
import { sanitizeRow } from './sanitize.js'

function esc(v: string | number): string {
  const s = String(v)
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

/** UTF-8 CSV with BOM (Excel-friendly). */
export function buildCsv(table: ExportTable): Buffer {
  const lines = [
    table.columns.map(esc).join(','),
    ...table.rows.map((r) => sanitizeRow(r).map(esc).join(',')),
  ]
  if (table.summary) {
    lines.push('')
    for (const [k, v] of Object.entries(table.summary)) {
      lines.push([esc(k), esc(v)].join(','))
    }
  }
  const body = lines.join('\r\n')
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(body, 'utf8')])
}
