import { DISPLAY_TIMEZONE } from './constants.js'
import { AppError } from '../errors.js'

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
/** Max inclusive calendar span (from..to) in Tashkent days. */
export const MAX_RANGE_DAYS = 366

export type ParsedDayRange = {
  fromDay: string
  toDay: string
  /** Inclusive start (UTC instant of Tashkent midnight on fromDay). */
  fromAt: Date
  /** Exclusive end (UTC instant of Tashkent midnight on day after toDay). */
  toExclusiveAt: Date
  dayCount: number
}

function tashkentMidnight(day: string): Date {
  if (!DAY_RE.test(day)) throw new AppError(400, 'VALIDATION_ERROR', 'Sana YYYY-MM-DD bo‘lishi kerak')
  const d = new Date(`${day}T00:00:00+05:00`)
  if (Number.isNaN(d.getTime())) throw new AppError(400, 'VALIDATION_ERROR', 'Sana noto‘g‘ri')
  return d
}

function addCalendarDays(day: string, delta: number): string {
  const start = tashkentMidnight(day)
  const next = new Date(start.getTime() + delta * 24 * 60 * 60 * 1000)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(next)
  const y = parts.find((p) => p.type === 'year')!.value
  const m = parts.find((p) => p.type === 'month')!.value
  const d = parts.find((p) => p.type === 'day')!.value
  return `${y}-${m}-${d}`
}

export function tashkentDayKey(ref: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ref)
  const y = parts.find((p) => p.type === 'year')!.value
  const m = parts.find((p) => p.type === 'month')!.value
  const d = parts.find((p) => p.type === 'day')!.value
  return `${y}-${m}-${d}`
}

/** Half-open [fromDay, toDay] inclusive calendar days → [fromAt, toExclusiveAt). */
export function parseDayRange(fromRaw: unknown, toRaw: unknown): ParsedDayRange {
  const fromDay = String(fromRaw ?? '').trim()
  const toDay = String(toRaw ?? '').trim()
  if (!DAY_RE.test(fromDay) || !DAY_RE.test(toDay)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'from/to YYYY-MM-DD bo‘lishi kerak')
  }
  const fromAt = tashkentMidnight(fromDay)
  const toStart = tashkentMidnight(toDay)
  if (toStart.getTime() < fromAt.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'to sanasi from dan oldin bo‘lmasin')
  }
  const dayCount = Math.floor((toStart.getTime() - fromAt.getTime()) / (24 * 60 * 60 * 1000)) + 1
  if (dayCount > MAX_RANGE_DAYS) {
    throw new AppError(400, 'VALIDATION_ERROR', `Davr ${MAX_RANGE_DAYS} kundan oshmasin`)
  }
  const toExclusiveAt = new Date(toStart.getTime() + 24 * 60 * 60 * 1000)
  return { fromDay, toDay, fromAt, toExclusiveAt, dayCount }
}

/** Previous period of the same length ending the day before `fromDay`. */
export function previousDayRange(range: ParsedDayRange): ParsedDayRange {
  const prevTo = addCalendarDays(range.fromDay, -1)
  const prevFrom = addCalendarDays(prevTo, -(range.dayCount - 1))
  return parseDayRange(prevFrom, prevTo)
}

export function eachDayKeys(range: ParsedDayRange): string[] {
  const keys: string[] = []
  for (let i = 0; i < range.dayCount; i++) keys.push(addCalendarDays(range.fromDay, i))
  return keys
}

export function dayKeyInTashkent(isoOrDate: Date): string {
  return tashkentDayKey(isoOrDate)
}

export { addCalendarDays, tashkentMidnight }
