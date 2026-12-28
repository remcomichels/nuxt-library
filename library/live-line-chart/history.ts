// What happened when, for a line that moves on by itself. Times are in ms.
//
// A new value is placed a little ahead of now, so the line is always on its way
// to a point it already knows. What has been drawn once never changes its shape.

export interface Moment {
  t: number
  /** NaN is no value: the line has a gap there. */
  v: number
  /** False for the extra point that keeps the line flat while nothing arrives. */
  real: boolean
  /** Fixed as soon as the line gets here. */
  slope?: number
}
export type LiveCurve = 'smooth' | 'straight' | 'step'

/** More points than this never fit in view. */
const MOST = 600
const round = (value: number) => Math.round(value * 100) / 100
export const toNumber = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN

/** Between two heights, leaving and arriving with these slopes. `part` goes from 0 to 1. */
function hermite(a: number, slopeA: number, b: number, slopeB: number, part: number): number {
  const rest = 1 - part
  return rest * rest * (1 + 2 * part) * a + rest * rest * part * slopeA + part * part * (3 - 2 * part) * b - part * part * rest * slopeB
}

export function createHistory() {
  let moments: Moment[] = []
  let version = 0

  /** Flat at a peak or dip, and never steep enough to go past a point. */
  function slopeAt(i: number): number {
    const between = (a?: Moment, b?: Moment) => {
      const slope = a && b && b.t > a.t ? (b.v - a.v) / (b.t - a.t) : Number.NaN
      return Number.isFinite(slope) ? slope : 0
    }
    const before = between(moments[i - 1], moments[i])
    const after = between(moments[i], moments[i + 1])
    if (i === 0) return after
    if (before * after <= 0) return 0
    return Math.sign(before) * Math.min(Math.abs(before + after) / 2, 3 * Math.abs(before), 3 * Math.abs(after))
  }

  /**
   * The line was going to land on the last point, but now it goes on from there.
   * Fixes what was drawn up to `clock` with an extra point, so the rest is free to change.
   */
  function bend(clock: number, gap: number): void {
    const a = moments.at(-2)
    const b = moments.at(-1)!
    if (!a || !(clock - a.t > gap && b.t - clock > gap) || !Number.isFinite(b.v - a.v) || a.v === b.v) return
    const length = b.t - a.t
    const part = (clock - a.t) / length
    const [from, to] = [(a.slope ?? 0) * length, b.slope! * length]
    const v = hermite(a.v, from, b.v, to, part)
    const slope = ((6 * part * part - 6 * part) * (a.v - b.v) + (3 * part * part - 4 * part + 1) * from + (3 * part * part - 2 * part) * to) / length
    moments.splice(-1, 1, { t: clock, v, real: false, slope }, { ...b, slope: undefined })
  }

  return {
    get version() { return version },
    get size() { return moments.length },
    get first() { return moments[0] },
    get last() { return moments.at(-1) },

    /** Starts over with values that are `interval` ms apart. The last one is at `end`. */
    start(values: number[], interval: number, end: number): void {
      const kept = values.slice(-MOST)
      moments = kept.map((v, i) => ({ t: end - (kept.length - 1 - i) * interval, v, real: true }))
      version++
    },

    /**
     * Adds what just arrived. The line gets there in `glide` ms. When it was
     * quiet for longer than `hold` ms, it first stays flat. A smooth line that is
     * already on its way (at `clock`) bends from where it is now.
     */
    add(values: number[], now: number, glide: number, hold: number, view: number, clock: number, curve: LiveCurve): void {
      const end = now + glide
      const last = moments.at(-1)
      const gap = view / MOST
      if (curve === 'smooth' && last?.slope !== undefined) bend(clock, gap)
      if (last && last.t < end - hold && !(last.real && end - last.t < gap)) moments.push({ t: end - hold, v: last.v, real: false })
      const from = Math.max(moments.at(-1)?.t ?? end, end - hold)
      const added = values.slice(-MOST)
      added.forEach((v, i) => {
        const t = from + (end - from) * (i + 1) / added.length
        const previous = moments.at(-1)
        // Closer together than you can see: keep the newest, so the list can't grow without end.
        const tooClose = previous?.real && t - previous.t < gap
        if (tooClose && (previous.slope === undefined || glide === 0)) {
          previous.v = v
          previous.slope = undefined
        } else {
          moments.push({ t, v, real: true })
        }
      })
      version++
    },

    /** The line is at `clock` now: the slope of every point it is heading for is final. */
    settle(clock: number): void {
      for (let i = moments.length - 1; i >= 0; i--) {
        if (moments[i]!.slope !== undefined) break
        if (i > 0 && moments[i - 1]!.t > clock) continue
        moments[i]!.slope = slopeAt(i)
        version++
      }
    },

    /**
     * Forgets what is out of view at `clock`, and what will already be out of
     * view when the line has caught up with `now`.
     */
    prune(clock: number, now: number, view: number): void {
      const next = moments.findIndex(({ t }) => t > clock)
      const kept = moments.filter((moment, i) => {
        const following = moments[i + 1]
        if (!following || i === next) return true
        return following.t >= (moment.t <= clock ? clock : now) - view
      })
      if (kept.length === moments.length) return
      moments = kept
      version++
    },

    /**
     * The line stood still for longer than fits in view. Moves what was visible
     * to just before the part that is still to come. Returns the new clock.
     */
    skip(clock: number, now: number, view: number): number {
      const next = moments.findIndex(({ t }) => t > clock)
      const shift = now - view - clock
      if (shift <= 0 || next < 0) return clock
      const heading = moments[next]!
      const before = moments[next - 1]
      const moving = before && Number.isFinite(heading.v - before.v) && heading.v !== before.v
      const headingTo = moving ? heading.t + shift : Math.max(heading.t, clock + shift)
      moments = [
        ...moments.slice(0, next).map(moment => ({ ...moment, t: moment.t + shift })),
        { ...heading, t: headingTo },
        ...moments.slice(next + 1).filter(({ t }) => t > headingTo),
      ]
      version++
      return clock + shift
    },

    /** The height of the line at time `t`. NaN when there is no line. */
    at(t: number, curve: LiveCurve): number {
      let i = moments.length - 1
      while (i >= 0 && moments[i]!.t > t) i--
      const a = moments[i]
      const b = moments[i + 1]
      if (!a) return Number.NaN
      if (!b || a.t === t) return a.v
      const part = (t - a.t) / (b.t - a.t)
      if (!Number.isFinite(b.v)) return Number.NaN
      if (curve === 'step') return Number.isFinite(a.v) ? part < 0.5 ? a.v : b.v : Number.NaN
      if (curve === 'straight') return a.v + (b.v - a.v) * part
      const length = b.t - a.t
      return hermite(a.v, (a.slope ?? slopeAt(i)) * length, b.v, (b.slope ?? slopeAt(i + 1)) * length, part)
    },

    /** The lowest and highest value from `from` onwards, or null without values. */
    range(from: number): [number, number] | null {
      let low = Infinity
      let high = -Infinity
      moments.forEach(({ v }, i) => {
        if (!Number.isFinite(v) || (moments[i + 1]?.t ?? Infinity) < from) return
        low = Math.min(low, v)
        high = Math.max(high, v)
      })
      return low <= high ? [low, high] : null
    },

    /** The real values between two times. */
    marks: (from: number, to: number): Moment[] =>
      moments.filter(({ t, v, real }) => real && Number.isFinite(v) && t >= from && t <= to).map(moment => ({ ...moment })),

    /** The `d` of the line. After the last value it stays flat until `until`. */
    path(x: (t: number) => number, y: (v: number) => number, until: number, curve: LiveCurve): string {
      let d = ''
      let drawing = false
      moments.forEach((b, i) => {
        if (!Number.isFinite(b.v)) {
          drawing = false
          return
        }
        const a = moments[i - 1]
        const [bx, by] = [round(x(b.t)), round(y(b.v))]
        if (!drawing || !a) {
          d += `M${bx},${by}h0`
        } else if (curve === 'step') {
          d += `H${round(x((a.t + b.t) / 2))}V${by}H${bx}`
        } else if (curve === 'straight') {
          d += `L${bx},${by}`
        } else {
          const third = (b.t - a.t) / 3
          d += `C${round(x(a.t + third))},${round(y(a.v + (a.slope ?? slopeAt(i - 1)) * third))} ${round(x(b.t - third))},${round(y(b.v - (b.slope ?? slopeAt(i)) * third))} ${bx},${by}`
        }
        drawing = true
      })
      const last = moments.at(-1)
      return drawing && last && last.t < until ? `${d}H${round(x(until))}` : d
    },
  }
}

/**
 * Which values are new in `next`? Works for lists that only grow and for lists
 * that also drop their oldest values. Null when it is another list altogether.
 */
export function addedTo<T>(previous: T[], next: T[]): T[] | null {
  if (previous.length === 0) return null
  for (let end = next.length; end > 0; end--) {
    const overlap = Math.min(end, previous.length)
    let same = true
    for (let i = 1; same && i <= overlap; i++) same = Object.is(next[end - i], previous.at(-i))
    if (same) return next.slice(end)
  }
  return next.length === 1 ? next : null
}

const UNITS: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 }
/** Labels that stay apart, however far the scale is zoomed in: 48,210 and 48,220 instead of twice 48.2K. */
export function tickLabels(ticks: number[], compact: (value: number) => string): string[] {
  const short = ticks.map(compact)
  const step = Math.abs((ticks[1] ?? 1) - (ticks[0] ?? 0)) || 1
  const sizeOf = (label: string) => Number(label.replace('−', '-').replace(/[,A-Z]/g, '')) * (UNITS[label.at(-1)!] ?? 1)
  if (ticks.every((tick, i) => Math.abs(sizeOf(short[i]!) - tick) < step / 100)) return short
  const digits = Math.min(12, Math.max(0, Math.ceil(-Math.log10(step)) + 1))
  const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: digits })
  return ticks.map(tick => format.format(tick + 0).replace('-', '−'))
}

const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]
/** How many seconds ago the labels below the chart are. */
export function timeSteps(seconds: number, count: number): number[] {
  const step = TIME_STEPS.find(size => size >= seconds / count) ?? Math.ceil(seconds / count / 3600) * 3600
  return Array.from({ length: Math.floor(seconds / step + 1e-9) + 1 }, (_, i) => i * step)
}

