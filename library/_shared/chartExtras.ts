// What charts can add to their marks: bands, notes, trends, values and a
// selection. Only the maths, so it also runs on the server.
import { formatNumber, labelWidth } from './chart'
import type { ChartPoint } from './chart'

export type ChartBackground = 'none' | 'dots' | 'squares' | 'lines' | 'hatch'
/** Marks a range. On the x axis `from` and `to` are names of points. Without one of them it runs to the edge. */
export interface ChartBand { from?: string | number, to?: string | number, axis?: 'x' | 'y', label?: string, color?: string, pattern?: boolean }
/** A text at one point. `at` is the name of the point, `series` the key of the line it belongs to. */
export interface ChartNote { at: string, series?: string, text: string }
export interface ChartArea { left: number, right: number, top: number, bottom: number }

/**
 * The straight line through the values with the smallest error: its height at the
 * first and the last place. NaN values don't count. `beyond` makes it longer on both
 * sides, in places: 0.5 for charts where every name has a column of its own.
 */
export function trendOf(values: number[], beyond = 0): { from: number, to: number } | null {
  const known = values.flatMap((value, i) => Number.isFinite(value) ? [{ i, value }] : [])
  if (known.length < 2) return null
  const middle = known.reduce((sum, { i }) => sum + i, 0) / known.length
  const mean = known.reduce((sum, { value }) => sum + value, 0) / known.length
  const slope = known.reduce((sum, { i, value }) => sum + (i - middle) * (value - mean), 0) / known.reduce((sum, { i }) => sum + (i - middle) ** 2, 0)
  return { from: mean - slope * (middle + beyond), to: mean + slope * (values.length - 1 - middle + beyond) }
}

/** The place of a name. For names with a column of their own, `side` tells which edge of it. */
export type ChartPlace = (name: string | number, side: 'from' | 'to') => number | undefined
/**
 * A band as a rectangle in pixels, cut off at the edges of the plot. Null when nothing
 * of it is in sight. In a `horizontal` chart the names are on the left and the values below.
 */
export function placeBand(band: ChartBand, area: ChartArea, toY: (value: number) => number, xOf: ChartPlace, horizontal = false): ChartArea | null {
  const named = band.axis === 'x'
  const onX = named !== horizontal
  const [low, high] = onX ? [area.left, area.right] : [area.top, area.bottom]
  // Values go up, everything else goes to the right or down.
  const up = !named && !horizontal
  const place = (value: string | number | undefined, side: 'from' | 'to', edge: number) => value === undefined ? edge : named ? xOf(value, side) : toY(Number(value))
  const ends = [place(band.from, 'from', up ? high : low), place(band.to, 'to', up ? low : high)]
  if (ends.some(end => end === undefined || !Number.isFinite(end))) return null
  const from = Math.max(low, Math.min(...ends as number[]))
  const to = Math.min(high, Math.max(...ends as number[]))
  if (to - from < 0.5) return null
  return onX ? { ...area, left: from, right: to } : { ...area, top: from, bottom: to }
}

export interface ChartLabel { x: number, y: number, text: string, series: number }
/**
 * Where the values of the points go: above the point, else below it, else
 * nowhere. Peaks and dips go first, because those are what you look for. With
 * `inside` they go on the points themselves, for the middle of an area.
 */
export function placeValues(series: Array<{ points: ChartPoint[], texts: string[] }>, area: ChartArea, inside = false): ChartLabel[] {
  const HEIGHT = 14
  const taken: ChartArea[] = []
  const free = (box: ChartArea) => box.top >= area.top - 12 && box.bottom <= area.bottom
    && taken.every(other => box.right < other.left || box.left > other.right || box.bottom < other.top || box.top > other.bottom)
  // No label on top of any point, also not of another line.
  if (!inside) for (const { points } of series) for (const { x, y } of points) if (Number.isFinite(y)) taken.push({ left: x - 3, right: x + 3, top: y - 3, bottom: y + 3 })
  const wanted = series.flatMap(({ points, texts }, s) => points.flatMap((point, i) => {
    if (!Number.isFinite(point.y)) return []
    const around = [points[i - 1]?.y, points[i + 1]?.y].filter((y): y is number => Number.isFinite(y))
    const peak = around.every(y => point.y <= y)
    const dip = around.every(y => point.y >= y)
    const last = i === points.length - 1
    return [{ point, text: texts[i]!, s, dip: dip && !peak, rank: last ? 0 : peak || dip ? 1 : 2 }]
  })).sort((a, b) => a.rank - b.rank)
  const placed: ChartLabel[] = []
  for (const { point, text, s, dip } of wanted) {
    const half = labelWidth([text]) / 2 + 3
    const x = Math.max(area.left + half - 3, Math.min(area.right - half + 3, point.x))
    for (const side of inside ? [0] : dip ? [1, -1] : [-1, 1]) {
      const y = point.y + side * 16
      const box = { left: x - half, right: x + half, top: y - HEIGHT / 2, bottom: y + HEIGHT / 2 }
      if (!free(box)) continue
      taken.push(box)
      placed.push({ x, y, text, series: s })
      break
    }
  }
  return placed
}

/** The place of a note: above its point, or below when there is no room. The text stays inside the plot. */
export function placeNote(point: ChartPoint, text: string, area: ChartArea): { x: number, y: number, below: boolean } {
  const half = labelWidth([text]) / 2 + 4
  const below = point.y - 46 < area.top
  return { below, y: below ? Math.min(area.bottom - 8, point.y + 40) : point.y - 38, x: Math.max(area.left + half, Math.min(area.right - half, point.x)) }
}

/**
 * Where the text of a line across the plot fits without covering anything: at the start, the end
 * or between the marks, above the line or else below it. Free nowhere: in the widest gap.
 */
export function placeGoal(y: number, wide: number, area: ChartArea, marks: ChartArea[]): { x: number, below: boolean, fits: boolean } {
  const from = area.left + 4
  const to = Math.max(from, area.right - 4 - wide)
  const sides = [...(y >= 20 ? [false] : []), ...(y + 20 <= area.bottom ? [true] : [])]
  let widest = { x: from, below: sides[0] ?? false, room: Number.NEGATIVE_INFINITY }
  for (const below of sides) {
    const [top, bottom] = below ? [y + 3, y + 20] : [y - 20, y - 3]
    const inWay = marks.filter(mark => mark.top < bottom && mark.bottom > top).sort((a, b) => a.left - b.left)
    // The free pieces between them.
    const gaps: Array<[number, number]> = []
    let free = from
    for (const mark of inWay) {
      if (mark.left - 6 > free) gaps.push([free, mark.left - 6])
      free = Math.max(free, mark.right + 6)
    }
    if (free < to + wide) gaps.push([free, to + wide])
    const fits = gaps.filter(([a, b]) => b - a >= wide)
    if (fits[0]?.[0] === from) return { x: from, below, fits: true }
    if (fits.at(-1)?.[1] === to + wide) return { x: to, below, fits: true }
    if (fits[0]) return { x: fits[0][0], below, fits: true }
    for (const [a, b] of gaps) if (b - a > widest.room) widest = { x: Math.max(from, Math.min(to, (a + b - wide) / 2)), below, room: b - a }
  }
  return { x: widest.x, below: widest.below, fits: false }
}

/** The difference between two values: '+420 (+35%)'. No percentage from zero, or from plus to minus. */
export function changeText(from: number, to: number, format: (value: number) => string = formatNumber): string {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return '–'
  const sign = (value: number) => value > 0 ? '+' : ''
  const difference = Number((to - from).toPrecision(12))
  const percent = from === 0 || from * to < 0 ? '' : ` (${sign(difference / Math.abs(from))}${formatNumber(Math.round(difference / Math.abs(from) * 100))}%)`
  return `${sign(difference)}${format(difference)}${percent}`
}

// The order in which the squares of a 4 × 4 block fill up, so every shade looks even.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const DITHER = 3
/**
 * Squares that get fewer from top to bottom, as the `d` of one path for a
 * <pattern> of 4 × `DITHER` pixels wide. `from` and `to` are how full it is, 0 to 1.
 */
export function ditherPath(height: number, from: number, to: number): string {
  const rows = Math.max(0, Math.min(400, Math.ceil(height / DITHER)))
  let path = ''
  for (let row = 0; row < rows; row++) {
    const full = from + (to - from) * (rows > 1 ? row / (rows - 1) : 0)
    for (let column = 0; column < 4; column++) {
      if ((BAYER[(row % 4) * 4 + column]! + 0.5) / 16 < full) path += `M${column * DITHER},${row * DITHER}h${DITHER}v${DITHER}h-${DITHER}z`
    }
  }
  return path
}
