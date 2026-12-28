// From a list of tasks to rows on a time axis. No Vue and no browser.
import { addTo, dateOf, dayOf, startOf } from './dates'
import type { DateUnit } from './dates'

export interface GanttTask {
  name: string
  /** The first day, such as '2027-03-01'. */
  from: string | null
  /** The last day, which counts too. A milestone doesn't need it. */
  to?: string | null
  id?: string
  group?: string
  /** 0 to 100. */
  progress?: number | null
  /** The names or ids of the tasks it waits for. */
  after?: string | string[]
  deadline?: string | null
  milestone?: boolean
  color?: string
}
export interface GanttRow {
  name: string
  group: string
  color?: string
  /** In days since 1970. `end` is where the last day ends. NaN without a date. */
  start: number
  end: number
  milestone: boolean
  progress: number
  /** Where the last possible day ends, or NaN. */
  deadline: number
  /** How many days it ends after its deadline. */
  late: number
  /** The rows it waits for. */
  after: number[]
}
export type GanttScale = 'day' | 'week' | 'month'
export interface GanttFrame { from: number, to: number }

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** The fewest pixels a day gets. With less room the plan scrolls. */
export const DAY_WIDTH: Record<GanttScale, number> = { day: 30, week: 4.4, month: 1.3 }
/** The widest a scrolling plan gets, in pixels. */
export const WIDEST = 12_000

export function readTasks(data: GanttTask[]): GanttRow[] {
  const places = new Map<string, number>()
  // Ids go first, so a name never takes the place of someone else's id.
  for (const key of ['id', 'name'] as const) data.forEach((task, i) => {
    const text = task[key]
    if (text !== undefined && text !== null && !places.has(String(text))) places.set(String(text), i)
  })
  return data.map((task, i) => {
    const milestone = task.milestone === true
    const dates = [dayOf(task.from), dayOf(task.to)].filter(Number.isFinite)
    let start = dates.length > 0 ? Math.min(...dates) : Number.NaN
    let end = dates.length > 0 ? Math.max(...dates) + 1 : Number.NaN
    // A milestone is one moment: the middle of its first day.
    if (milestone) start = end = start + 0.5
    const deadline = dayOf(task.deadline) + 1
    const after = [task.after ?? []].flat().map(one => places.get(String(one))).filter((at): at is number => at !== undefined && at !== i)
    return {
      name: String(task.name ?? ''), group: String(task.group ?? ''), color: task.color, start, end, milestone, deadline,
      progress: typeof task.progress === 'number' && Number.isFinite(task.progress) ? Math.max(0, Math.min(100, task.progress)) : Number.NaN,
      late: Math.max(0, Math.ceil(end) - deadline) || 0,
      after: [...new Set(after)],
    }
  })
}

/** The row itself and everything it waits for, also through other tasks. */
export function waitsFor(rows: Array<{ after: number[] }>, row: number): Set<number> {
  const found = new Set<number>()
  const next = [row]
  while (next.length > 0) {
    const i = next.pop()!
    if (found.has(i) || !rows[i]) continue
    found.add(i)
    next.push(...rows[i].after)
  }
  return found
}

export function pickScale(wanted: 'auto' | GanttScale, days: number): GanttScale {
  const scale = wanted === 'auto' ? (days <= 24 ? 'day' : days <= 210 ? 'week' : 'month') : wanted
  const order: GanttScale[] = ['day', 'week', 'month']
  return order.slice(order.indexOf(scale)).find(one => days * DAY_WIDTH[one] <= WIDEST) ?? 'month'
}

/** The first and last day, made wider to whole weeks or months. */
export function frameOf(from: number, to: number, scale: GanttScale): GanttFrame {
  const start = startOf(from, scale)
  const last = startOf(Math.max(from, Math.ceil(to) - 1), scale)
  return { from: start, to: addTo(last, scale, 1) }
}

export interface GanttTicks {
  small: Array<{ at: number, label: string }>
  /** What stands above them. `labels` runs from long to short: take the first that fits. */
  big: Array<{ from: number, to: number, labels: string[] }>
}
/** The dates along the top: days or weeks below their month, months below their year. */
export function ticksOf(frame: GanttFrame, scale: GanttScale, dayWidth: number, months: string[] = MONTHS): GanttTicks {
  const long = (month: number) => months[month] ?? MONTHS[month]!
  const short = (month: number) => Array.from(long(month)).slice(0, 3).join('')
  const unit: DateUnit = scale === 'month' ? 'month' : scale
  // Months skip some when they get narrow: quarters, half years, years, 2 years, 5 years…
  let step = 1
  if (scale === 'month') {
    const fits = (count: number) => count * 30.4 * dayWidth >= 38
    step = [1, 2, 3, 6].find(fits) ?? 0
    for (let power = 12; step === 0; power *= 10) step = [1, 2, 5].map(times => times * power).find(fits) ?? 0
  }
  let at = frame.from
  if (step > 1) {
    const { year, month } = dateOf(at)
    const past = (year * 12 + month) % step
    at = addTo(at, 'month', past === 0 ? 0 : step - past)
  }
  const small: GanttTicks['small'] = []
  for (; at < frame.to && small.length < 2000; at = addTo(at, unit, step)) {
    const { year, month, day } = dateOf(at)
    small.push({ at, label: scale !== 'month' ? String(day) : step >= 12 ? String(year) : short(month) })
  }
  const big: GanttTicks['big'] = []
  if (step >= 12) return { small, big }
  const above = scale === 'month' ? 'year' : 'month'
  for (let from = startOf(frame.from, above); from < frame.to && big.length < 2000; from = addTo(from, above, 1)) {
    const { year, month } = dateOf(from)
    big.push({
      from: Math.max(from, frame.from), to: Math.min(addTo(from, above, 1), frame.to),
      labels: above === 'year' ? [String(year)] : [`${long(month)} ${year}`, `${short(month)} ${year}`, short(month)],
    })
  }
  return { small, big }
}
