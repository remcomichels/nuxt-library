// The maths of the sunburst: from a tree to rings. No Vue and no browser.
import { arcPath, onCircle } from '../_shared/chart'

export interface SunburstPart {
  label: string
  /** For a part without children. A part with children is as big as they are together. */
  value?: number | null
  children?: SunburstPart[]
  color?: string
}

export interface Part {
  /** The labels from the middle to here, so a part is recognised in new data. */
  id: string
  label: string
  path: string[]
  /** NaN when it is missing. */
  value: number
  depth: number
  parent: Part | null
  hasChildren: boolean
  /** Which part of the first ring this belongs to. -1 is the middle. */
  branch: number
  color?: string
  /** How many rings away from the part that gave the colour. */
  shade: number
  /** Where it is in the whole circle, in turns. */
  from: number
  to: number
}

/** Where a part is drawn: angles in turns, radii from 0 to 1. */
export interface Place { from: number, to: number, inner: number, outer: number, alpha: number }

const BETWEEN = '\u0001'
export const isInside = (part: Part, other: Part): boolean => part.id === other.id || part.id.startsWith(other.id + BETWEEN)
export const idAbove = (id: string): string => id.slice(0, Math.max(0, id.lastIndexOf(BETWEEN)))

/** All parts in one list, every parent before its children. */
export function listParts(data?: SunburstPart | null): Part[] {
  const parts: Part[] = []

  function visit(source: SunburstPart, parent: Part | null, id: string, branch: number): Part {
    const children = source.children ?? []
    const label = String(source.label ?? '')
    const part: Part = {
      id, label, parent, branch,
      path: parent ? [...parent.path, label] : [label],
      value: typeof source.value === 'number' && Number.isFinite(source.value) ? source.value : Number.NaN,
      depth: parent ? parent.depth + 1 : 0,
      hasChildren: children.length > 0,
      color: source.color || parent?.color,
      shade: !parent?.parent || source.color ? 0 : parent.shade + 1,
      from: 0, to: 0,
    }
    parts.push(part)
    if (part.hasChildren) {
      const seen = new Map<string, number>()
      const listed = children.map((child, i) => {
        const name = String(child.label ?? '')
        const times = seen.get(name) ?? 0
        seen.set(name, times + 1)
        return visit(child, part, `${id}${BETWEEN}${name}${times > 0 ? `\u0002${times}` : ''}`, parent ? branch : i)
      })
      part.value = listed.reduce((sum, child) => sum + size(child), 0)
    }
    return part
  }

  const middle = visit(data ?? { label: '' }, null, '', -1)
  if (middle.hasChildren && middle.value > 0 && Number.isFinite(middle.value)) middle.to = 1
  // Parents come first, so theirs is known by the time a child needs it.
  const used = new Map<Part, number>()
  for (const part of parts) {
    const { parent } = part
    if (!parent) continue
    const before = used.get(parent) ?? 0
    const place = (sum: number) => sum >= parent.value ? parent.to : parent.from + (parent.to - parent.from) * sum / parent.value
    part.from = parent.value > 0 ? place(before) : parent.from
    part.to = parent.value > 0 ? place(before + size(part)) : parent.from
    used.set(parent, before + size(part))
  }
  return parts
}

/** A circle can't show less than nothing. */
const size = (part: Part) => part.value > 0 ? part.value : 0

/** How many rings there are around `middle`, at most `most`. */
export function countRings(parts: Part[], middle: Part, most: number): number {
  const deepest = parts.reduce((depth, part) => part.to > part.from && isInside(part, middle) ? Math.max(depth, part.depth) : depth, 0)
  return Math.max(1, Math.min(most, deepest - middle.depth))
}

/** Where every part goes when `middle` is in the middle. Parts out of view get no width or no thickness. */
export function placeParts(parts: Part[], middle: Part, most: number, hole: number): Map<string, Place> {
  const rings = countRings(parts, middle, most)
  // One ring on its own stays slim, so it doesn't turn into a pie.
  const thickness = (1 - hole) / (rings === 1 && most > 1 ? 2 : rings)
  const start = 1 - thickness * rings
  const edge = (ring: number) => ring < 0 ? 0 : Math.min(1, start + ring * thickness)
  const width = middle.to - middle.from
  const turn = (at: number) => width > 0 ? Math.min(1, Math.max(0, (at - middle.from) / width)) : 0
  return new Map(parts.map((part) => {
    const ring = part.depth - middle.depth
    return [part.id, { from: turn(part.from), to: turn(part.to), inner: edge(ring - 1), outer: edge(ring), alpha: ring > 0 ? 1 : ring === 0 ? 0.16 : 0 }]
  }))
}

export const mix = (a: Place, b: Place, t: number): Place => t >= 1 ? b : {
  from: a.from + (b.from - a.from) * t,
  to: a.to + (b.to - a.to) * t,
  inner: a.inner + (b.inner - a.inner) * t,
  outer: a.outer + (b.outer - a.outer) * t,
  alpha: a.alpha + (b.alpha - a.alpha) * t,
}

/** New parts open up from nothing, right after the part before them. */
export function withNewParts(parts: Part[], from: Map<string, Place>, to: Map<string, Place>): Map<string, Place> {
  const all = new Map<string, Place>()
  const ends = new Map<Part | null, number>()
  for (const part of parts) {
    const at = ends.get(part.parent) ?? (part.parent ? all.get(part.parent.id)!.from : 0)
    const place = from.get(part.id) ?? { ...to.get(part.id)!, from: at, to: at }
    all.set(part.id, place)
    ends.set(part.parent, place.to)
  }
  return all
}

const round = (value: number) => Math.round(value * 100) / 100
const TURN = Math.PI * 2

/** The `d` of one part, in pixels: 2px of space around it that is as wide inside as outside, and soft corners. */
export function partPath(cx: number, cy: number, inner: number, outer: number, from: number, to: number): string {
  const width = to - from
  if (!(width > 0) || !(outer - inner > 0.1)) return ''
  if (width > 0.9999) return arcPath(cx, cy, inner, outer, 0, 1)
  const low = Math.max(0.5, inner)
  const corner = Math.min(3, (outer - low) / 2, width * TURN * low / 4)
  const gap = (radius: number) => Math.min(1 / (TURN * radius), width / 4)
  const bend = (radius: number) => Math.min(corner / (TURN * radius), width / 5)
  const at = (radius: number, turn: number) => {
    const { x, y } = onCircle(cx, cy, radius, turn)
    return `${round(x)},${round(y)}`
  }
  const arc = (radius: number, sweep: 0 | 1) => {
    const [a, b] = [from + gap(radius) + bend(radius), to - gap(radius) - bend(radius)]
    return `A${round(radius)},${round(radius)} 0 ${b - a > 0.5 ? 1 : 0} ${sweep} ${at(radius, sweep ? b : a)}`
  }
  const [o, i] = [gap(outer), gap(low)]
  return `M${at(outer, from + o + bend(outer))}${arc(outer, 1)}Q${at(outer, to - o)} ${at(outer - corner, to - o)}`
    + `L${at(low + corner, to - i)}Q${at(low, to - i)} ${at(low, to - i - bend(low))}${arc(low, 0)}`
    + `Q${at(low, from + i)} ${at(low + corner, from + i)}L${at(outer - corner, from + o)}Q${at(outer, from + o)} ${at(outer, from + o + bend(outer))}Z`
}

/** How a label reads: level, turned with the ring, or from the middle outwards. In order of preference. */
export const WAYS = ['level', 'around', 'outwards'] as const
export type Way = typeof WAYS[number]

/** Does a text of this size fit inside the part when it reads this way? Radii in pixels. */
export function textFits(place: Place, width: number, height: number, way: Way): boolean {
  const middle = ((place.from + place.to) / 2 - 0.25) * TURN
  const radius = (place.inner + place.outer) / 2
  // Seen from the text: how far the centre of the circle is to its side and below it.
  const angle = { level: middle, around: Math.PI / 2, outwards: 0 }[way]
  const [x, y] = [Math.cos(angle) * radius, Math.sin(angle) * radius]
  const [w, h] = [width / 2, height / 2]
  const closest = Math.hypot(Math.max(0, Math.abs(x) - w), Math.max(0, Math.abs(y) - h))
  const farthest = Math.hypot(Math.abs(x) + w, Math.abs(y) + h)
  if (closest < place.inner + 3 || farthest > place.outer - 5) return false
  const half = (place.to - place.from) * Math.PI
  return [[x - w, y - h], [x + w, y - h], [x - w, y + h], [x + w, y + h]].every(([px, py]) => {
    const turned = Math.atan2(py!, px!) - angle
    const off = Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned)))
    return (half - off) * Math.hypot(px!, py!) >= 4
  })
}
