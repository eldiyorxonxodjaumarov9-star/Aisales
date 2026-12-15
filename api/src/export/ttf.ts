import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export type TtfFont = {
  bytes: Buffer
  unitsPerEm: number
  ascent: number
  descent: number
  /** Unicode code point → glyph id */
  glyphId: (cp: number) => number
  /** Advance width in font units */
  advance: (gid: number) => number
}

function readU16(buf: Buffer, off: number) {
  return buf.readUInt16BE(off)
}
function readI16(buf: Buffer, off: number) {
  return buf.readInt16BE(off)
}
function readU32(buf: Buffer, off: number) {
  return buf.readUInt32BE(off)
}

function findTable(buf: Buffer, tag: string): { offset: number; length: number } | null {
  const numTables = readU16(buf, 4)
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16
    const name = buf.toString('ascii', o, o + 4)
    if (name === tag) return { offset: readU32(buf, o + 8), length: readU32(buf, o + 12) }
  }
  return null
}

function parseCmapFormat4(buf: Buffer, offset: number): (cp: number) => number {
  const segCount = readU16(buf, offset + 6) / 2
  const endCountOff = offset + 14
  const startCountOff = endCountOff + 2 + segCount * 2
  const idDeltaOff = startCountOff + segCount * 2
  const idRangeOff = idDeltaOff + segCount * 2
  return (cp: number) => {
    for (let i = 0; i < segCount; i++) {
      const end = readU16(buf, endCountOff + i * 2)
      const start = readU16(buf, startCountOff + i * 2)
      if (cp < start || cp > end) continue
      const idRangePos = idRangeOff + i * 2
      const rangeOffset = readU16(buf, idRangePos)
      const delta = readI16(buf, idDeltaOff + i * 2)
      if (rangeOffset === 0) return (cp + delta) & 0xffff
      const glyphOffset = idRangePos + rangeOffset + (cp - start) * 2
      const glyph = readU16(buf, glyphOffset)
      if (glyph === 0) return 0
      return (glyph + delta) & 0xffff
    }
    return 0
  }
}

export function loadTtf(filePath: string): TtfFont {
  const bytes = fs.readFileSync(filePath)
  const head = findTable(bytes, 'head')
  const hhea = findTable(bytes, 'hhea')
  const maxp = findTable(bytes, 'maxp')
  const hmtx = findTable(bytes, 'hmtx')
  const cmap = findTable(bytes, 'cmap')
  if (!head || !hhea || !maxp || !hmtx || !cmap) throw new Error('TTF tables missing')

  const unitsPerEm = readU16(bytes, head.offset + 18)
  const ascent = readI16(bytes, hhea.offset + 4)
  const descent = readI16(bytes, hhea.offset + 6)
  const numHMetrics = readU16(bytes, hhea.offset + 34)
  const numGlyphs = readU16(bytes, maxp.offset + 4)

  const advances = new Uint16Array(numGlyphs)
  for (let i = 0; i < numHMetrics; i++) {
    advances[i] = readU16(bytes, hmtx.offset + i * 4)
  }
  const lastAdv = advances[Math.max(0, numHMetrics - 1)] ?? 0
  for (let i = numHMetrics; i < numGlyphs; i++) advances[i] = lastAdv

  // Prefer Windows Unicode BMP cmap (platform 3, encoding 1)
  const numSub = readU16(bytes, cmap.offset + 2)
  let glyphId: (cp: number) => number = () => 0
  for (let i = 0; i < numSub; i++) {
    const so = cmap.offset + 4 + i * 8
    const platform = readU16(bytes, so)
    const encoding = readU16(bytes, so + 2)
    const subOff = cmap.offset + readU32(bytes, so + 4)
    const format = readU16(bytes, subOff)
    if (platform === 3 && encoding === 1 && format === 4) {
      glyphId = parseCmapFormat4(bytes, subOff)
      break
    }
    if (platform === 0 && format === 4) glyphId = parseCmapFormat4(bytes, subOff)
  }

  return {
    bytes,
    unitsPerEm,
    ascent,
    descent,
    glyphId,
    advance: (gid) => advances[gid] ?? lastAdv,
  }
}

let cached: TtfFont | null = null

export function defaultExportFont(): TtfFont {
  if (cached) return cached
  const here = path.dirname(fileURLToPath(import.meta.url))
  const candidates = [
    path.resolve(here, '../../assets/fonts/arial.ttf'),
    path.resolve(process.cwd(), 'assets/fonts/arial.ttf'),
  ]
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      cached = loadTtf(c)
      return cached
    }
  }
  throw new Error('Export font not found (assets/fonts/arial.ttf)')
}
