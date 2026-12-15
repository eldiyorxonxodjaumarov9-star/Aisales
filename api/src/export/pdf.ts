import type { ExportTable } from './types.js'
import { sanitizeRow } from './sanitize.js'
import { defaultExportFont, type TtfFont } from './ttf.js'

function pdfEscapeName(s: string) {
  return s.replace(/[()\\]/g, '')
}

function toGlyphHex(font: TtfFont, text: string): { hex: string; widthEm: number } {
  let hex = ''
  let width = 0
  for (const ch of text) {
    const cp = ch.codePointAt(0)!
    if (cp > 0xffff) continue // BMP only for Identity-H simple path
    const gid = font.glyphId(cp) || font.glyphId(0x3f) // ?
    hex += gid.toString(16).padStart(4, '0').toUpperCase()
    width += font.advance(gid)
  }
  return { hex, widthEm: width }
}

function wrapLine(font: TtfFont, text: string, maxWidthPt: number, fontSize: number): string[] {
  const scale = fontSize / font.unitsPerEm
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w
    const { widthEm } = toGlyphHex(font, trial)
    if (widthEm * scale <= maxWidthPt || !cur) {
      cur = trial
    } else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  // Hard-break very long tokens
  const out: string[] = []
  for (const line of lines) {
    const { widthEm } = toGlyphHex(font, line)
    if (widthEm * scale <= maxWidthPt) {
      out.push(line)
      continue
    }
    let chunk = ''
    for (const ch of line) {
      const trial = chunk + ch
      const w = toGlyphHex(font, trial).widthEm * scale
      if (w > maxWidthPt && chunk) {
        out.push(chunk)
        chunk = ch
      } else chunk = trial
    }
    if (chunk) out.push(chunk)
  }
  return out.length ? out : ['']
}

function drawText(font: TtfFont, text: string, x: number, y: number, size: number, color = '0 0 0'): string {
  const { hex } = toGlyphHex(font, text)
  if (!hex) return ''
  return `BT /F1 ${size} Tf ${color} rg ${x.toFixed(2)} ${y.toFixed(2)} Td <${hex}> Tj ET`
}

/**
 * Multi-page landscape PDF with embedded TTF (Cyrillic/Uzbek), wrapped cells,
 * repeating header row, page numbers, filter subtitle + generated-at.
 */
export function buildPdf(table: ExportTable, font: TtfFont = defaultExportFont(), generatedAtIso?: string): Buffer {
  const W = 842
  const H = 595
  const margin = 36
  const fontSize = 9
  const headerSize = 9
  const titleSize = 14
  const usable = W - margin * 2
  const rows = table.rows.map((r) => sanitizeRow(r).map(String))
  const weights = table.columns.map((c, i) => {
    const sample = rows.slice(0, 80).map((r) => (r[i] ?? '').length)
    return Math.min(40, Math.max(c.length, ...sample, 4) + 2)
  })
  const totalW = weights.reduce((a, b) => a + b, 0) || 1
  const widths = weights.map((w) => (w / totalW) * usable)
  const xs = widths.map((_, i) => margin + widths.slice(0, i).reduce((a, b) => a + b, 0))

  type PrepRow = { lines: string[][]; height: number }
  const lineH = fontSize + 4
  const prep: PrepRow[] = rows.map((r) => {
    const lines = r.map((cell, i) => wrapLine(font, cell, Math.max(24, widths[i]! - 8), fontSize))
    const height = Math.max(1, ...lines.map((l) => l.length)) * lineH + 4
    return { lines, height }
  })

  const pages: string[] = []
  let idx = 0
  const genLabel = generatedAtIso ?? new Date().toISOString()
  const pageCountEstimate = () => {
    // First pass naive — we build sequentially
    return 0
  }
  void pageCountEstimate

  const builtPages: { ops: string[] }[] = []
  while (idx < prep.length || builtPages.length === 0) {
    const ops: string[] = []
    let y = H - margin
    ops.push(drawText(font, table.title, margin, y - 16, titleSize, '0.09 0.14 0.23'))
    y -= 28
    const sub = `${table.subtitle} · Tayyorlandi: ${genLabel}`
    for (const line of wrapLine(font, sub, usable, 8)) {
      ops.push(drawText(font, line, margin, y - 8, 8, '0.45 0.5 0.6'))
      y -= 12
    }
    y -= 6

    // header background
    const headerH = lineH + 6
    ops.push(`0.93 0.95 1 rg ${margin} ${y - headerH + 4} ${usable} ${headerH} re f`)
    table.columns.forEach((c, i) => {
      const clipped = wrapLine(font, c, widths[i]! - 8, headerSize)[0] ?? c
      ops.push(drawText(font, clipped, xs[i]! + 4, y - 10, headerSize, '0.09 0.14 0.23'))
    })
    y -= headerH

    const bottom = margin + 20
    while (idx < prep.length) {
      const row = prep[idx]!
      if (y - row.height < bottom && idx > 0) break
      // row rule
      ops.push(`0.9 0.92 0.96 RG 0.5 w ${margin} ${y - row.height + 4} m ${margin + usable} ${y - row.height + 4} l S`)
      row.lines.forEach((cellLines, i) => {
        cellLines.forEach((ln, li) => {
          ops.push(drawText(font, ln, xs[i]! + 4, y - 10 - li * lineH, fontSize, '0.09 0.14 0.23'))
        })
      })
      y -= row.height
      idx++
    }

    if (table.summary && idx >= prep.length) {
      y -= 8
      for (const [k, v] of Object.entries(table.summary)) {
        ops.push(drawText(font, `${k}: ${v}`, margin, y - 10, 9, '0.09 0.14 0.23'))
        y -= 14
      }
    }

    builtPages.push({ ops })
    if (idx >= prep.length) break
    if (builtPages.length > 200) break
  }

  const pageCount = builtPages.length
  builtPages.forEach((p, i) => {
    p.ops.push(
      drawText(
        font,
        `SalesAI · ${i + 1} / ${pageCount}`,
        margin,
        margin - 8,
        8,
        '0.6 0.65 0.74',
      ),
    )
    pages.push(p.ops.filter(Boolean).join('\n'))
  })

  // Assemble PDF objects
  const fontBytes = font.bytes
  const objs: (string | Buffer)[] = []
  // 1 Catalog, 2 Pages, 3 Font Type0, 4 CIDFont, 5 FontDescriptor, 6 FontFile2, 7 ToUnicode
  const fontFileObj = 6
  const toUnicode = buildToUnicode(font, table)

  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objs[3] = `<< /Type /Font /Subtype /Type0 /BaseFont /${pdfEscapeName('Arial')} /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 7 0 R >>`
  objs[4] = `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${pdfEscapeName('Arial')} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 5 0 R /DW 1000 /CIDToGIDMap /Identity >>`
  objs[5] = `<< /Type /FontDescriptor /FontName /${pdfEscapeName('Arial')} /Flags 32 /FontBBox [ -1000 -400 2000 1200 ] /ItalicAngle 0 /Ascent ${Math.round((font.ascent / font.unitsPerEm) * 1000)} /Descent ${Math.round((font.descent / font.unitsPerEm) * 1000)} /CapHeight 700 /StemV 80 /FontFile2 ${fontFileObj} 0 R >>`
  objs[6] = Buffer.concat([
    Buffer.from(`<< /Length ${fontBytes.length} /Length1 ${fontBytes.length} >>\nstream\n`),
    fontBytes,
    Buffer.from('\nendstream'),
  ])
  objs[7] = `<< /Length ${toUnicode.length} >>\nstream\n${toUnicode}\nendstream`

  const kids: string[] = []
  let nextId = 8
  pages.forEach((content) => {
    const pageId = nextId++
    const contentId = nextId++
    kids.push(`${pageId} 0 R`)
    objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`
    objs[contentId] = `<< /Length ${Buffer.byteLength(content, 'utf8')} >>\nstream\n${content}\nendstream`
  })
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`

  const parts: Buffer[] = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')]
  const offsets: number[] = []
  let abs = parts[0]!.length
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = abs
    const body = objs[i]!
    const chunk =
      typeof body === 'string'
        ? Buffer.from(`${i} 0 obj\n${body}\nendobj\n`)
        : Buffer.concat([Buffer.from(`${i} 0 obj\n`), body, Buffer.from('\nendobj\n')])
    parts.push(chunk)
    abs += chunk.length
  }
  const xrefPos = abs
  let xref = `xref\n0 ${objs.length}\n0000000000 65535 f \n`
  for (let i = 1; i < objs.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  xref += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`
  parts.push(Buffer.from(xref))
  return Buffer.concat(parts)
}

function buildToUnicode(font: TtfFont, table: ExportTable): string {
  // Minimal ToUnicode covering characters appearing in the export
  const cps = new Set<number>()
  const add = (s: string) => {
    for (const ch of s) {
      const cp = ch.codePointAt(0)!
      if (cp <= 0xffff) cps.add(cp)
    }
  }
  add(table.title)
  add(table.subtitle)
  table.columns.forEach(add)
  table.rows.slice(0, 500).forEach((r) => r.forEach((c) => add(String(c))))
  const bf: string[] = []
  for (const cp of cps) {
    const gid = font.glyphId(cp)
    if (!gid) continue
    bf.push(`<${gid.toString(16).padStart(4, '0')}> <${cp.toString(16).padStart(4, '0')}>`)
  }
  const chunks: string[] = []
  for (let i = 0; i < bf.length; i += 100) {
    const slice = bf.slice(i, i + 100)
    chunks.push(`${slice.length} beginbfchar\n${slice.join('\n')}\nendbfchar`)
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${chunks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`
}
