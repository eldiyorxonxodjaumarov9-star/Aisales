import { DISPLAY_TIMEZONE } from './constants.js'

/** Start of calendar day in Asia/Tashkent, as UTC Date. */
export function startOfTashkentDay(ref: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ref)
  const y = parts.find((p) => p.type === 'year')?.value
  const m = parts.find((p) => p.type === 'month')?.value
  const d = parts.find((p) => p.type === 'day')?.value
  if (!y || !m || !d) throw new Error('Failed to resolve Tashkent day')
  // Tashkent is UTC+5 year-round (no DST)
  return new Date(`${y}-${m}-${d}T00:00:00+05:00`)
}

export function endOfTashkentDay(ref: Date = new Date()): Date {
  const start = startOfTashkentDay(ref)
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1)
}

export function isOverdueOpen(dueAt: Date, now: Date = new Date()): boolean {
  return dueAt.getTime() < now.getTime()
}

export function isDueToday(dueAt: Date, now: Date = new Date()): boolean {
  const start = startOfTashkentDay(now).getTime()
  const end = endOfTashkentDay(now).getTime()
  const t = dueAt.getTime()
  return t >= start && t <= end
}
