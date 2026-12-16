import { createRequire } from 'node:module'
import path from 'node:path'
import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'

export type Cell = string | number
export interface Table {
  title: string
  subtitle: string
  columns: string[]
  /** Relative column widths for PDF/XLSX. */
  widths: number[]
  rows: Cell[][]
}
export type Format = 'csv' | 'xlsx' | 'pdf'

/**
 * Spreadsheet formula injection guard: text that a spreadsheet would run as a formula
 * (starts with = + - @ tab or CR) gets a leading apostrophe. Numbers stay numbers.
 */
export function safeText(v: Cell): Cell {
  if (typeof v === 'number') return v
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
}

export function toCsv(t: Table): Buffer {
  const esc = (v: Cell) => {
    const s = String(safeText(v))
    return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const body = [t.columns, ...t.rows].map((r) => r.map(esc).join(',')).join('\r\n')
  return Buffer.from(`﻿${body}\r\n`, 'utf8') // BOM: Excel opens UTF-8 (Cyrillic, ‘) correctly
}

export async function toXlsx(t: Table): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'SalesAI'
  const ws = wb.addWorksheet(t.title.slice(0, 31))
  ws.addRow([t.title]).font = { bold: true, size: 14 }
  ws.addRow([t.subtitle]).font = { color: { argb: 'FF667085' } }
  ws.addRow([])
  const header = ws.addRow(t.columns)
  header.font = { bold: true }
  header.eachCell((c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } }
  })
  for (const r of t.rows) ws.addRow(r.map(safeText))
  ws.columns.forEach((col, i) => {
    col.width = Math.max(10, Math.min(45, (t.widths[i] ?? 1) * 14))
  })
  ws.views = [{ state: 'frozen', ySplit: 4 }]
  return Buffer.from(await wb.xlsx.writeBuffer())
}

const require = createRequire(import.meta.url)
const fontDir = path.join(path.dirname(require.resolve('dejavu-fonts-ttf/package.json')), 'ttf')
const FONT = path.join(fontDir, 'DejaVuSans.ttf')
const FONT_BOLD = path.join(fontDir, 'DejaVuSans-Bold.ttf')

/** A4 landscape table with an embedded Unicode font (Latin, Cyrillic, ‘ ’), repeated header and page numbers. */
export function toPdf(t: Table): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true, info: { Title: t.title, Creator: 'SalesAI' } })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    doc.registerFont('body', FONT)
    doc.registerFont('bold', FONT_BOLD)

    const left = doc.page.margins.left
    const usable = doc.page.width - left - doc.page.margins.right
    const bottom = doc.page.height - doc.page.margins.bottom - 14
    const total = t.widths.reduce((a, b) => a + b, 0)
    const widths = t.widths.map((w) => (w / total) * usable)
    const pad = 4
    const size = 8.5

    const rowHeight = (cells: string[], font: string) => {
      doc.font(font).fontSize(size)
      return Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: widths[i]! - pad * 2 }))) + pad * 2
    }
    const drawRow = (cells: string[], y: number, font: string, fill?: string) => {
      const h = rowHeight(cells, font)
      if (fill) doc.rect(left, y, usable, h).fill(fill)
      doc.fillColor('#101828').font(font).fontSize(size)
      let x = left
      cells.forEach((c, i) => {
        doc.text(c, x + pad, y + pad, { width: widths[i]! - pad * 2, lineBreak: true })
        x += widths[i]!
      })
      doc.moveTo(left, y + h).lineTo(left + usable, y + h).lineWidth(0.5).strokeColor('#E4E7EC').stroke()
      return h
    }

    doc.font('bold').fontSize(15).fillColor('#101828').text(t.title, left, doc.page.margins.top)
    doc.font('body').fontSize(9).fillColor('#667085').text(t.subtitle)
    let y = doc.y + 10
    const header = t.columns
    y += drawRow(header, y, 'bold', '#EEF2FF')
    for (const r of t.rows) {
      const cells = r.map((c) => String(c))
      const h = rowHeight(cells, 'body')
      if (y + h > bottom) {
        doc.addPage()
        y = doc.page.margins.top
        y += drawRow(header, y, 'bold', '#EEF2FF')
      }
      y += drawRow(cells, y, 'body')
    }

    const range = doc.bufferedPageRange()
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i)
      // Writing inside the bottom margin would make pdfkit add a blank page; lift the margin for the footer.
      const margin = doc.page.margins.bottom
      doc.page.margins.bottom = 0
      doc.font('body').fontSize(8).fillColor('#98A2B3')
      doc.text(`${i + 1} / ${range.count}`, left, doc.page.height - margin + 8, { width: usable, align: 'right', lineBreak: false })
      doc.page.margins.bottom = margin
    }
    doc.end()
  })
}

export const MIME: Record<Format, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
}

export async function render(t: Table, f: Format): Promise<Buffer> {
  if (f === 'csv') return toCsv(t)
  if (f === 'xlsx') return toXlsx(t)
  return toPdf(t)
}
