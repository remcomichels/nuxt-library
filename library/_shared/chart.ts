// The maths every chart shares. No Vue and no browser, so it also runs on the server.
import type { InjectionKey, Ref } from 'vue'

/** Natural is the roundest, and may go a little past the values. Smooth never does. */
export type ChartCurve = 'natural' | 'smooth' | 'straight' | 'step'

/** How grid lines look. faded disappears towards the sides. */
export type ChartGridLines = 'solid' | 'dashed' | 'faded'

export interface ChartPoint { x: number, y: number }
export interface ChartTick { at: number, label: string }
export interface ChartLegendItem { label: string, color: string, shape?: 'line' | 'block' }
export interface ChartTip {
  /** Where it points to, in pixels inside the chart. */
  x: number
  y: number
  title?: string
  rows: Array<{ label?: string, value: string, color?: string }>
}
export interface ChartTable { columns: string[], rows: Array<Array<string | number>> }

/** A function that turns a value into a position. The range may run backwards. */
export function linear([from, to]: [number, number], [start, end]: [number, number]): (value: number) => number {
  const span = to - from
  return value => span === 0 ? (start + end) / 2 : start + (value - from) / span * (end - start)
}

/** Round steps around `min` and `max`: 3 to 97 becomes 0, 20, … 100. */
export function niceScale(min: number, max: number, count = 5): { min: number, max: number, ticks: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) [min, max] = [0, 1]
  if (min > max) [min, max] = [max, min]
  if (min === max) [min, max] = min === 0 ? [0, 1] : [Math.min(0, min), Math.max(0, max)]
  const rough = (max - min) / Math.max(1, count)
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find(factor => factor * power >= rough * 0.999) ?? 10) * power
  const first = Math.floor(min / step + 1e-9)
  const last = Math.ceil(max / step - 1e-9)
  // Twelve digits: without that, 3 × 0.1 is 0.30000000000000004.
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)))
  return { min: ticks[0]!, max: ticks.at(-1)!, ticks }
}

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
/** With a real minus sign, which is as wide as a plus. */
const write = (format: Intl.NumberFormat, value: number) => format.format(value + 0).replace('-', '−')
/** 1284.5 → 1,284.5. The language is fixed, so server and browser agree. */
export const formatNumber = (value: number): string => write(NUMBER, value)
/** For axes: in full under 10,000, then 10K and 1.2M. */
export const formatCompact = (value: number): string => Math.abs(value) < 10_000 ? formatNumber(value) : write(COMPACT, value)

/** About how wide a label is, in pixels. A little generous. Works on the server. */
export const labelWidth = (labels: string[], fontSize = 12): number =>
  Math.ceil(Math.max(0, ...labels.map(label => label.length)) * fontSize * 0.6)

/** Which of `count` labels to show when each needs `space` pixels of `width`. Always the first. */
export function pickLabels(count: number, width: number, space: number): number[] {
  const step = Math.max(1, Math.ceil(count * space / Math.max(1, width)))
  return Array.from({ length: Math.ceil(count / step) }, (_, i) => i * step)
}

/** The index of the position closest to `at`, or null for an empty list. */
export function nearest(positions: number[], at: number): number | null {
  let best: number | null = null
  positions.forEach((position, i) => {
    if (Number.isFinite(position) && (best === null || Math.abs(position - at) < Math.abs(positions[best]! - at))) best = i
  })
  return best
}

const round = (value: number) => Math.round(value * 100) / 100
const fine = (value: number) => Math.round(value * 10_000) / 10_000

/**
 * The `d` of a line. A point whose y is NaN leaves a gap. `smooth` never goes
 * above or below the points themselves, so it doesn't invent peaks.
 */
export function linePath(points: ChartPoint[], curve: ChartCurve = 'smooth'): string {
  const parts: ChartPoint[][] = [[]]
  for (const point of points) {
    if (Number.isFinite(point.x) && Number.isFinite(point.y)) parts.at(-1)!.push(point)
    else if (parts.at(-1)!.length > 0) parts.push([])
  }
  return parts.filter(part => part.length > 0).map(part => partPath(part, curve)).join('')
}

function partPath(points: ChartPoint[], curve: ChartCurve): string {
  const first = points[0]!
  let path = `M${round(first.x)},${round(first.y)}`
  if (points.length === 1) return `${path}h0` // a dot, with round line ends
  const slopes = curve === 'smooth' || curve === 'natural' ? slopesOf(points, curve) : []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const third = (b.x - a.x) / 3
    if (curve === 'step') path += `H${round((a.x + b.x) / 2)}V${round(b.y)}H${round(b.x)}`
    else if (curve === 'straight') path += `L${round(b.x)},${round(b.y)}`
    else path += `C${round(a.x + third)},${round(a.y + slopes[i - 1]! * third)} ${round(b.x - third)},${round(b.y - slopes[i]! * third)} ${round(b.x)},${round(b.y)}`
  }
  return path
}

/** The height of the drawn line at `x`, NaN in a gap. Outside the line: its nearest end. Steps are cut short, so a dot never jumps. */
export function curveAt(points: ChartPoint[], x: number, curve: ChartCurve = 'smooth'): number {
  if (points.length === 0) return Number.NaN
  const next = points.findIndex(point => point.x >= x)
  if (next === -1) return points.at(-1)!.y
  if (next === 0 || points[next]!.x === x) return points[next]!.y
  const [a, b] = [points[next - 1]!, points[next]!]
  if (!Number.isFinite(a.y) || !Number.isFinite(b.y)) return Number.NaN
  const wide = b.x - a.x
  const t = (x - a.x) / wide
  if (curve === 'straight' || curve === 'step') return a.y + (b.y - a.y) * t
  // The part of the line without gaps around it, like in the path.
  let [first, last] = [next - 1, next]
  while (Number.isFinite(points[first - 1]?.y)) first--
  while (Number.isFinite(points[last + 1]?.y)) last++
  const slopes = slopesOf(points.slice(first, last + 1), curve)
  const [from, to] = [slopes[next - 1 - first]! * wide, slopes[next - first]! * wide]
  return a.y + t * (from + t * (3 * (b.y - a.y) - 2 * from - to + t * (from + to - 2 * (b.y - a.y))))
}

/** The slope at every point. Smooth is flat at a peak or dip, and never steep enough to overshoot. */
function slopesOf(points: ChartPoint[], curve: 'smooth' | 'natural'): number[] {
  const between = points.slice(1).map((b, i) => {
    const a = points[i]!
    return b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x)
  })
  if (curve === 'natural' && points.every((point, i) => i === 0 || point.x > points[i - 1]!.x)) return naturalSlopes(points, between)
  return points.map((_, i) => {
    const before = between[i - 1] ?? between[i]!
    const after = between[i] ?? between[i - 1]!
    if (before * after <= 0) return 0
    return Math.sign(before) * Math.min(Math.abs(before + after) / 2, 3 * Math.abs(before), 3 * Math.abs(after))
  })
}

/** The slopes of a natural cubic spline: the bend never changes abruptly. Between equal points it stays flat. */
function naturalSlopes(points: ChartPoint[], between: number[]): number[] {
  const last = points.length - 1
  // One equation per point: before * previous + own * this + after * next = sum. Solved from left to right and back.
  const factors: number[] = []
  const slopes: number[] = []
  points.forEach((point, i) => {
    let [before, own, after, sum] = [0, 1, 0, 0]
    if (between[i - 1] !== 0 && between[i] !== 0) {
      before = i > 0 ? 1 / (point.x - points[i - 1]!.x) : 0
      after = i < last ? 1 / (points[i + 1]!.x - point.x) : 0
      own = 2 * (before + after)
      sum = 3 * ((between[i - 1] ?? 0) * before + (between[i] ?? 0) * after)
    }
    const rest = own - before * (factors[i - 1] ?? 0)
    factors.push(after / rest)
    slopes.push((sum - before * (slopes[i - 1] ?? 0)) / rest)
  })
  for (let i = last - 1; i >= 0; i--) slopes[i]! -= factors[i]! * slopes[i + 1]!
  return slopes
}

/** Follows the mouse from point to point without a jump, but stays close to the points. `xs` runs from left to right. */
export function magnet(xs: number[], x: number): number {
  const next = xs.findIndex(point => point >= x)
  if (next === -1) return xs.at(-1) ?? x
  if (next === 0) return xs[0]!
  const [a, b] = [xs[next - 1]!, xs[next]!]
  const t = (x - a) / (b - a)
  return a + (b - a) * t * t * (3 - 2 * t)
}

/** A point on a circle. Angles are in turns: 0 is the top, 0.25 the right. */
export function onCircle(cx: number, cy: number, radius: number, turn: number): ChartPoint {
  const angle = (turn - 0.25) * Math.PI * 2
  // Rounded, because browsers and servers differ in the last digits of cos and sin.
  return { x: fine(cx + Math.cos(angle) * radius), y: fine(cy + Math.sin(angle) * radius) }
}

/** The `d` of a ring segment, or of a pie slice when `inner` is 0. Angles are in turns. */
export function arcPath(cx: number, cy: number, inner: number, outer: number, from: number, to: number): string {
  if (!(to > from) || !(outer > 0)) return ''
  const end = Math.min(to, from + 1)
  if (end - from > 0.9999) {
    const circle = (r: number, sweep: 0 | 1) => {
      const [a, b] = [onCircle(cx, cy, r, 0), onCircle(cx, cy, r, 0.5)]
      return `M${round(a.x)},${round(a.y)}A${round(r)},${round(r)} 0 1 ${sweep} ${round(b.x)},${round(b.y)}A${round(r)},${round(r)} 0 1 ${sweep} ${round(a.x)},${round(a.y)}Z`
    }
    return circle(outer, 1) + (inner > 0 ? circle(inner, 0) : '')
  }
  const large = end - from > 0.5 ? 1 : 0
  const at = (r: number, turn: number) => {
    const { x, y } = onCircle(cx, cy, r, turn)
    return `${round(x)},${round(y)}`
  }
  const outside = `M${at(outer, from)}A${round(outer)},${round(outer)} 0 ${large} 1 ${at(outer, end)}`
  return inner > 0
    ? `${outside}L${at(inner, end)}A${round(inner)},${round(inner)} 0 ${large} 0 ${at(inner, from)}Z`
    : `${outside}L${round(cx)},${round(cy)}Z`
}

/** Fast at first, then slowing down. */
export const easeOut = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3

/**
 * How far part `index` of `count` is (0 to 1) while the whole chart is at
 * `progress`. The parts start one after the other; `overlap` 1 starts them together.
 */
export function enter(progress: number, index = 0, count = 1, overlap = 0.6): number {
  const wait = count > 1 ? (1 - overlap) * index / (count - 1) : 0
  return easeOut((progress - wait) / (count > 1 ? Math.max(0.01, overlap) : 1))
}

/** The name of the active point on the x axis: its text, width and middle. It stays inside the chart. */
export function nameOnAxis(label: string, x: number, width: number): { text: string, wide: number, x: number } {
  const text = label.length > 20 ? `${label.slice(0, 19).trimEnd()}…` : label
  const wide = Math.min(width, labelWidth([text]) + 22)
  return { text, wide, x: Math.max(wide / 2, Math.min(width - wide / 2, x)) }
}

/** How ChartFrame tells ChartHover and the tooltip where the marker is: an x in pixels, or null. */
export const MARKER: InjectionKey<Readonly<Ref<number | null>>> = Symbol('remco-chart-marker')
