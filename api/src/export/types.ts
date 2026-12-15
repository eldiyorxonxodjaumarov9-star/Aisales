export type ExportFormat = 'csv' | 'xlsx' | 'pdf'
export type ExportDataset = 'leads' | 'sales' | 'sellers' | 'calls'

export type Cell = string | number

export type ExportTable = {
  title: string
  columns: string[]
  rows: Cell[][]
  /** Shown on PDF / as subtitle */
  subtitle: string
  /** Matching rows (always ≤ limit when a file is produced) */
  totalMatching: number
  /** Always false when a table is returned; over-limit throws EXPORT_LIMIT_EXCEEDED. */
  truncated: boolean
  limit: number
  /** Optional footer totals as strings (never floating money precision loss) */
  summary?: Record<string, string>
}

/** Hard cap — matching rows above this must not produce a file. */
export const EXPORT_ROW_LIMIT = 5_000

export const EXPORT_LIMIT_MESSAGE = 'Natija 5 000 yozuvdan oshdi. Filtrni toraytiring.'
export const EXPORT_EMPTY_MESSAGE = 'Ma’lumot topilmadi'

export const EXPORT_UNAVAILABLE = new Set<ExportDataset>(['calls'])
