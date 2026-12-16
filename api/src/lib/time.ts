/** Date helpers for company time zones. Day keys are YYYY-MM-DD in the company's zone. */

export const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

/** Offset of `tz` from UTC at instant `t`, in ms (positive east of Greenwich). */
export function tzOffsetMs(t: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(t))
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return asUtc - Math.floor(t / 1000) * 1000
}

/** The UTC instant of local midnight starting `dayKey` in `tz`. */
export function startOfDayUtc(dayKey: string, tz: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number]
  const guess = Date.UTC(y, m - 1, d)
  let t = guess - tzOffsetMs(guess, tz)
  t = guess - tzOffsetMs(t, tz) // second pass settles DST edges
  return new Date(t)
}

export function addDaysKey(dayKey: string, n: number): string {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** Today's day key in `tz`. */
export function todayKey(tz: string, now = Date.now()): string {
  return new Date(now + tzOffsetMs(now, tz)).toISOString().slice(0, 10)
}

export function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86400000) + 1
}

export function isValidZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** A day range [from, to] inclusive, as UTC bounds [start, end). */
export function rangeBounds(fromKey: string, toKey: string, tz: string) {
  return { start: startOfDayUtc(fromKey, tz), end: startOfDayUtc(addDaysKey(toKey, 1), tz) }
}
