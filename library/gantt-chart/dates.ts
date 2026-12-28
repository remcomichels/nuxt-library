// Dates as whole numbers: the days since 1 January 1970, always in UTC. So the
// server and the browser agree, and summer time changes nothing.

const DAY = 86_400_000

export type DateUnit = 'day' | 'week' | 'month' | 'year'
/** `month` runs from 0 to 11 and `weekday` from 0 (Monday) to 6 (Sunday). */
export interface DateParts { year: number, month: number, day: number, weekday: number }

const fromParts = (year: number, month: number, day: number): number => {
  // Not Date.UTC(year, …): that turns the year 50 into 1950.
  const date = new Date(0)
  return date.setUTCFullYear(year, month, day) / DAY
}

/** '2027-03-01' → a day number. A time after it doesn't count. NaN when it isn't a real date. */
export function dayOf(text: unknown): number {
  const [, year, month, day] = typeof text === 'string' ? /^\s*(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(text) ?? [] : []
  if (!year) return Number.NaN
  const value = fromParts(Number(year), Number(month) - 1, Number(day))
  const real = dateOf(value)
  return real.month === Number(month) - 1 && real.day === Number(day) ? value : Number.NaN
}

export function dateOf(value: number): DateParts {
  const whole = Math.floor(value)
  const date = new Date(whole * DAY)
  // 1 January 1970 was a Thursday.
  return { year: date.getUTCFullYear(), month: date.getUTCMonth(), day: date.getUTCDate(), weekday: (((whole + 3) % 7) + 7) % 7 }
}

/** The first day of the week, month or year that `value` is in. Weeks start on Monday. */
export function startOf(value: number, unit: DateUnit): number {
  const { year, month, weekday } = dateOf(value)
  if (unit === 'year') return fromParts(year, 0, 1)
  if (unit === 'month') return fromParts(year, month, 1)
  return Math.floor(value) - (unit === 'week' ? weekday : 0)
}

/** `count` units later. For months and years, `value` is the first day of one. */
export function addTo(value: number, unit: DateUnit, count: number): number {
  if (unit === 'day' || unit === 'week') return value + count * (unit === 'week' ? 7 : 1)
  const { year, month, day } = dateOf(value)
  return unit === 'year' ? fromParts(year + count, month, day) : fromParts(year, month + count, day)
}

export function isoOf(value: number): string {
  const { year, month, day } = dateOf(value)
  return [String(year).padStart(4, '0'), String(month + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
}
