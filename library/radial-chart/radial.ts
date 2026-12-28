// The maths of a chart around a circle. Angles are in turns: 0 is the top, 0.25 the right.
import { arcPath, onCircle } from '../_shared/chart'
import type { ChartPoint } from '../_shared/chart'

const TAU = Math.PI * 2
const round = (value: number) => Math.round(value * 100) / 100
const at = (cx: number, cy: number, radius: number, turn: number) => {
  const { x, y } = onCircle(cx, cy, radius, turn)
  return `${round(x)},${round(y)}`
}
/** Which way is outwards at this angle. */
export const direction = (turn: number): ChartPoint => onCircle(0, 0, 1, turn)

export interface Corners { outerStart?: number, outerEnd?: number, innerStart?: number, innerEnd?: number }
/**
 * The `d` of a bar that follows the circle. `gap` is the empty space to the next
 * one in pixels: as wide at the inside as at the outside.
 */
export function wedge(cx: number, cy: number, inner: number, outer: number, from: number, to: number, gap = 0, corners: Corners = {}): string {
  const wide = to - from
  if (!(wide > 0) || !(outer - inner > 0.05) || !(outer > 0.5)) return ''
  if (wide > 0.9999) return arcPath(cx, cy, Math.max(0, inner), outer, 0, 1)
  const low = Math.max(0.01, inner)
  const pad = (radius: number) => Math.min(wide / 2, Math.asin(Math.min(1, gap / 2 / radius)) / TAU)
  const point = (radius: number, side: 1 | -1, extra = 0) => at(cx, cy, radius, side === 1 ? from + pad(radius) + extra : to - pad(radius) - extra)
  const most = (radius: number) => Math.max(0, Math.min((outer - low) / 2, (wide / 2 - pad(radius)) * TAU * radius))
  const size = (corner: number | undefined, radius: number) => Math.min(corner ?? 0, most(radius))
  const [a, b, c, d] = [size(corners.outerStart, outer), size(corners.outerEnd, outer), size(corners.innerEnd, low), size(corners.innerStart, low)]
  const large = (radius: number) => wide - 2 * pad(radius) > 0.5 ? 1 : 0
  const bend = (size: number, corner: string, end: string) => size > 0.05 ? `Q${corner} ${end}` : ''
  return `M${point(outer - a, 1)}${bend(a, point(outer, 1), point(outer, 1, a / outer / TAU))}`
    + `A${round(outer)},${round(outer)} 0 ${large(outer)} 1 ${point(outer, -1, b / outer / TAU)}${bend(b, point(outer, -1), point(outer - b, -1))}`
    + `L${point(low + c, -1)}${bend(c, point(low, -1), point(low, -1, c / low / TAU))}`
    + `A${round(low)},${round(low)} 0 ${large(low)} 0 ${point(low, 1, d / low / TAU)}${bend(d, point(low, 1), point(low + d, 1))}Z`
}

/** A circle as part of a path. */
export const dotPath = (x: number, y: number, radius: number): string => radius > 0.2
  ? `M${round(x - radius)},${round(y)}a${round(radius)},${round(radius)} 0 1 0 ${round(radius * 2)},0a${round(radius)},${round(radius)} 0 1 0 ${round(-radius * 2)},0Z`
  : ''

export interface Polar { turn: number, radius: number }
interface Run { points: Polar[], loop: boolean }

/** The parts of a line without gaps. `closed` lines go on from the last point to the first. */
function runsOf(points: Polar[], closed: boolean): Run[] {
  const gap = points.findIndex(point => !Number.isFinite(point.radius))
  if (gap === -1) return points.length > 0 ? [{ points, loop: closed && points.length > 1 }] : []
  // Starts right after a gap, so a part that crosses the start stays whole.
  const order = closed ? [...points.slice(gap + 1), ...points.slice(0, gap + 1).map(point => ({ ...point, turn: point.turn + 1 }))] : points
  const runs: Run[] = [{ points: [], loop: false }]
  for (const point of order) {
    if (Number.isFinite(point.radius)) runs.at(-1)!.points.push(point)
    else if (runs.at(-1)!.points.length > 0) runs.push({ points: [], loop: false })
  }
  return runs.filter(run => run.points.length > 0)
}

/** How steep the line is at every point. Smooth, but never further in or out than the points themselves. */
function slopesOf({ points, loop }: Run): { all: Polar[], slopes: number[] } {
  const last = points.length - 1
  const all = loop ? [...points, { radius: points[0]!.radius, turn: points[0]!.turn + 1 }] : points
  const between = all.slice(1).map((point, i) => (point.radius - all[i]!.radius) / ((point.turn - all[i]!.turn) || 1))
  const slopes = all.map((_, i) => {
    const before = between[i - 1] ?? (loop ? between[last] : between[i]) ?? 0
    const after = between[i] ?? (loop ? between[0] : between[i - 1]) ?? 0
    if (before * after <= 0) return 0
    return Math.sign(before) * Math.min(Math.abs(before + after) / 2, 3 * Math.abs(before), 3 * Math.abs(after))
  })
  return { all, slopes }
}

function runPath(cx: number, cy: number, run: Run, start = 'M'): string {
  const { all, slopes } = slopesOf(run)
  const first = all[0]!
  let path = `${start}${at(cx, cy, first.radius, first.turn)}`
  if (all.length === 1) return `${path}h0`
  // The direction of the line at a point: along the circle, and in or out.
  const handle = (i: number, length: number) => {
    const { radius, turn } = all[i]!
    const [out, along] = [direction(turn), direction(turn + 0.25)]
    const [x, y] = [radius * out.x + length * (slopes[i]! / TAU * out.x + radius * along.x), radius * out.y + length * (slopes[i]! / TAU * out.y + radius * along.y)]
    return `${round(cx + x)},${round(cy + y)}`
  }
  for (let i = 1; i < all.length; i++) {
    const length = 4 / 3 * Math.tan((all[i]!.turn - all[i - 1]!.turn) * TAU / 4)
    path += `C${handle(i - 1, length)} ${handle(i, -length)} ${at(cx, cy, all[i]!.radius, all[i]!.turn)}`
  }
  return run.loop ? `${path}Z` : path
}

export const curvePath = (cx: number, cy: number, points: Polar[], closed: boolean): string =>
  runsOf(points, closed).map(run => runPath(cx, cy, run)).join('')

/** The area between a line and its base. Fill it with the even-odd rule. */
export function areaPath(cx: number, cy: number, points: Array<Polar & { base: number }>, closed: boolean): string {
  return runsOf(points, closed).filter(run => run.points.length > 1).map((run) => {
    const base = run.points.map(point => ({ turn: point.turn, radius: (point as Polar & { base: number }).base }))
    if (run.loop) return runPath(cx, cy, run) + runPath(cx, cy, { points: base, loop: true })
    return `${runPath(cx, cy, run)}${runPath(cx, cy, { points: base.reverse(), loop: false }, 'L')}Z`
  }).join('')
}

/** How far from the middle the line is at this angle. NaN in a gap. */
export function radiusAt(points: Polar[], turn: number, closed: boolean): number {
  for (const run of runsOf(points, closed)) {
    const { all, slopes } = slopesOf(run)
    // The same angle, some rounds earlier or later.
    for (const place of closed ? [turn - 1, turn, turn + 1, turn + 2] : [turn]) {
      const i = all.findIndex((point, j) => point.turn - 1e-6 <= place && (all[j + 1]?.turn ?? point.turn) + 1e-6 >= place)
      const [a, b] = [all[i], all[i + 1]]
      if (!a) continue
      if (!b || b.turn === a.turn) return a.radius
      const wide = b.turn - a.turn
      const t = (place - a.turn) / wide
      const [from, to] = [slopes[i]! * wide, slopes[i + 1]! * wide]
      return a.radius + t * (from + t * (3 * (b.radius - a.radius) - 2 * from - to + t * (from + to - 2 * (b.radius - a.radius))))
    }
  }
  return Number.NaN
}

/** A line that follows the circle. */
export function arcLine(radius: number, from: number, sweep: number): string {
  if (!(radius > 0) || !(sweep > 0)) return ''
  const size = round(radius)
  const start = `M${at(0, 0, radius, from)}`
  if (sweep > 0.9999) return `${start}A${size},${size} 0 1 1 ${at(0, 0, radius, from + 0.5)}A${size},${size} 0 1 1 ${at(0, 0, radius, from)}Z`
  return `${start}A${size},${size} 0 ${sweep > 0.5 ? 1 : 0} 1 ${at(0, 0, radius, from + sweep)}`
}
/** A straight line outwards. */
export const rayLine = (turn: number, inner: number, outer: number): string => `M${at(0, 0, inner, turn)}L${at(0, 0, outer, turn)}`

/** The hour in a name such as '14', '14:30' or '2 pm'. NaN when there is none. */
export function hourOf(name: string): number {
  const found = name.match(/^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:([ap])\.?m)?/i)
  if (!found) return Number.NaN
  const half = found[3]?.toLowerCase()
  const hour = Number(found[1])
  return (half ? hour % 12 + (half === 'p' ? 12 : 0) : hour) + Number(found[2] ?? 0) / 60
}

export interface Box { left: number, right: number, top: number, bottom: number }
export const boxAround = (x: number, y: number, wide: number, tall: number): Box => ({ left: x - wide / 2, right: x + wide / 2, top: y - tall / 2, bottom: y + tall / 2 })
export const touches = (a: Box, b: Box, space = 0): boolean =>
  a.left < b.right + space && a.right > b.left - space && a.top < b.bottom + space && a.bottom > b.top - space
/** Half the size of a text, seen from this angle. */
export const reachOf = (turn: number, wide: number, tall: number): number => {
  const { x, y } = direction(turn)
  return Math.abs(x) * wide / 2 + Math.abs(y) * tall / 2
}
/** The middle of a text that stands just outside a circle. */
export const outside = (radius: number, turn: number, wide: number, tall: number): ChartPoint => onCircle(0, 0, radius + reachOf(turn, wide, tall), turn)

/** Which places get their name, so no two names touch. `boxes` are in order around the circle. */
export function pickNames(boxes: Box[], round: boolean, always = -1): number[] {
  const count = boxes.length
  if (count === 0) return []
  const choose = (step: number) => Array.from({ length: Math.max(1, round ? Math.floor(count / step) : Math.ceil(count / step)) }, (_, i) => i * step)
  const fits = (chosen: number[]) => chosen.every((place, i) => chosen.slice(i + 1).every(other => !touches(boxes[place]!, boxes[other]!, 3)))
  let step = Math.max(1, Math.ceil(count / 72))
  while (step < count && !fits(choose(step))) step++
  // Equal steps all the way around look calmer.
  if (round) {
    let even = step
    while (count % even !== 0) even++
    if (even <= step * 2 && fits(choose(even))) step = even
  }
  const chosen = choose(step)
  if (always < 0 || always >= count || chosen.includes(always)) return chosen
  return [...chosen.filter(place => !touches(boxes[place]!, boxes[always]!, 3)), always].sort((a, b) => a - b)
}

/** The box around part of a circle, its middle included. */
export function sectorBox(radius: number, from: number, sweep: number): Box {
  const turns = [from, from + sweep]
  for (let quarter = Math.ceil(from * 4); quarter / 4 < from + sweep; quarter++) turns.push(quarter / 4)
  const points = [{ x: 0, y: 0 }, ...turns.map(turn => onCircle(0, 0, radius, turn))]
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)]
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

/** The largest circle for which everything around it (`boxesAt`, seen from the middle) stays inside the chart. */
export function fitCircle(width: number, height: number, from: number, sweep: number, boxesAt: (radius: number) => Box[]): { cx: number, cy: number, radius: number } {
  const around = (radius: number): Box => {
    const sector = sectorBox(radius, from, sweep)
    const box = boxesAt(radius).reduce((all, one) => ({
      left: Math.min(all.left, one.left), right: Math.max(all.right, one.right), top: Math.min(all.top, one.top), bottom: Math.max(all.bottom, one.bottom),
    }), sector)
    // What is the same on both sides stays in the middle, also when one name is longer.
    if (Math.abs(sector.left + sector.right) < 0.5) {
      box.right = Math.max(box.right, -box.left)
      box.left = -box.right
    }
    if (Math.abs(sector.top + sector.bottom) < 0.5) {
      box.bottom = Math.max(box.bottom, -box.top)
      box.top = -box.bottom
    }
    return box
  }
  let [low, high] = [4, Math.max(4, width, height)]
  for (let i = 0; i < 24; i++) {
    const radius = (low + high) / 2
    const box = around(radius)
    if (box.right - box.left <= width - 2 && box.bottom - box.top <= height - 2) low = radius
    else high = radius
  }
  const box = around(low)
  return { radius: low, cx: width / 2 - (box.left + box.right) / 2, cy: height / 2 - (box.top + box.bottom) / 2 }
}

export interface Span { from: number, to: number, first: boolean, last: boolean }
/** From where to where each value of one moment runs. Values below zero stack the other way. */
export function spansOf(row: number[], stack: boolean): Span[] {
  if (!stack) return row.map(value => ({ from: 0, to: value, first: true, last: true }))
  const sum = { up: 0, down: 0 }
  return row.map((value, i) => {
    const side = value < 0 ? 'down' : 'up'
    const from = sum[side]
    if (Number.isFinite(value)) sum[side] += value
    const beyond = row.slice(i + 1).some(other => side === 'up' ? other > 0 : other < 0)
    return { from, to: Number.isFinite(value) ? sum[side] : Number.NaN, first: from === 0, last: !beyond }
  })
}

/** A round amount per dot, so the longest column has at most `most` dots. */
export function perDot(range: number, most: number): number {
  const rough = range / Math.max(1, most)
  if (!(rough > 0) || !Number.isFinite(rough)) return 1
  const power = 10 ** Math.floor(Math.log10(rough))
  return ([1, 2, 2.5, 5, 10].find(factor => factor * power >= rough * 0.999) ?? 10) * power
}
