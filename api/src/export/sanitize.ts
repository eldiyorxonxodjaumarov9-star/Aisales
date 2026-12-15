import type { Cell } from './types.js'

const FORMULA_RE = /^[=+\-@\t\r]/

/** Prevent spreadsheet formula injection when cell is opened in Excel/Sheets. */
export function sanitizeCell(value: Cell): Cell {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return ''
    // Keep numbers that fit JS safe integer; else string (caller should prefer string for BigInt).
    if (!Number.isSafeInteger(value)) return String(value)
    return value
  }
  let s = String(value ?? '')
  // Neutralize formula-like prefixes
  if (FORMULA_RE.test(s)) s = `'${s}`
  return s
}

export function sanitizeRow(row: Cell[]): Cell[] {
  return row.map(sanitizeCell)
}

/**
 * Excel IEEE double loses integer precision above 2^53-1.
 * Store such amounts as text so so'm totals stay exact.
 */
export function amountCell(som: bigint | string | number): string {
  const s = typeof som === 'bigint' ? som.toString() : String(som)
  if (!/^\d+$/.test(s)) return sanitizeCell(s) as string
  const n = Number(s)
  if (Number.isSafeInteger(n)) return s // still as text for phone-like consistency of money columns? 
  // Spec: values beyond Excel precision → text. Safe integers may be numeric in XLSX;
  // we always export money as text to avoid any precision/format surprises.
  return s
}

export function moneyAsText(som: bigint | string | number): string {
  const s = typeof som === 'bigint' ? som.toString() : String(som).replace(/[^\d]/g, '')
  return s || '0'
}
