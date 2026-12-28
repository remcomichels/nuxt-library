// The maths of the scatter chart. Places are parts of the plot (0 to 1), so they don't depend on its size.

export interface Place { x: number, y: number, size: number }
/** `value * scale + shift` is the place of a value on an axis. */
export interface Axis { scale: number, shift: number }
export interface Stage { x: Axis, y: Axis, places: Map<string, Place>, trend: [number, number] | null }
export interface Circle { x: number, y: number, r: number }
export interface Box { left: number, right: number, top: number, bottom: number }

const between = (a: number, b: number, t: number) => a + (b - a) * t
const mixAxis = (a: Axis, b: Axis, t: number): Axis => ({ scale: between(a.scale, b.scale, t), shift: between(a.shift, b.shift, t) })

/** The lowest and highest value, stretched to `range`. Never a span of zero. */
export function domainOf(values: number[], range: number[] = []): [number, number] {
  let min = Infinity
  let max = -Infinity
  for (const value of [...values, ...range]) {
    if (!Number.isFinite(value)) continue
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  if (min > max) return [0, 1]
  const extra = min === max ? Math.abs(min) / 2 || 1 : 0
  return [min - extra, max + extra]
}

export const axisOf = ([min, max]: [number, number]): Axis => ({ scale: 1 / (max - min), shift: -min / (max - min) })

/** Least squares: the height of the line at the left and right edge, or null when there is no such line. */
export function trendOf(places: Place[]): [number, number] | null {
  const mean = (pick: (place: Place) => number) => places.reduce((sum, place) => sum + pick(place), 0) / places.length
  const x = mean(place => place.x)
  const y = mean(place => place.y)
  const spread = mean(place => (place.x - x) ** 2)
  if (places.length < 2 || !(spread > 1e-12)) return null
  const slope = mean(place => (place.x - x) * (place.y - y)) / spread
  return [y - slope * x, y + slope * (1 - x)]
}

/** The stage on its way from `a` to `b`. New dots grow where they belong, dots that are gone shrink where they were. */
export function mixStage(a: Stage, b: Stage, t: number): Stage {
  if (t >= 1) return b
  const places = new Map<string, Place>()
  for (const [key, to] of b.places) {
    const from = a.places.get(key) ?? { ...to, size: 0 }
    places.set(key, { x: between(from.x, to.x, t), y: between(from.y, to.y, t), size: between(from.size, to.size, t) })
  }
  for (const [key, from] of a.places) {
    if (!places.has(key)) places.set(key, { ...from, size: from.size * (1 - t) })
  }
  return {
    x: mixAxis(a.x, b.x, t), y: mixAxis(a.y, b.y, t), places,
    trend: a.trend && b.trend ? [between(a.trend[0], b.trend[0], t), between(a.trend[1], b.trend[1], t)] : b.trend,
  }
}

export function sameStage(a: Stage, b: Stage): boolean {
  const flat = (stage: Stage) => [stage.x.scale, stage.x.shift, stage.y.scale, stage.y.shift, ...(stage.trend ?? [])]
  const numbers = flat(b)
  if (a.places.size !== b.places.size || flat(a).length !== numbers.length || flat(a).some((value, i) => value !== numbers[i])) return false
  for (const [key, to] of b.places) {
    const from = a.places.get(key)
    if (!from || from.x !== to.x || from.y !== to.y || from.size !== to.size) return false
  }
  return true
}

/**
 * The dot at the pointer. Inside several dots, the smallest wins: that one lies
 * on top. Outside, the one with the closest edge, at most `reach` pixels away.
 */
export function dotAt(dots: Circle[], x: number, y: number, reach: number): number | null {
  let best: number | null = null
  let bestScore = [reach, 0, 0]
  dots.forEach((dot, i) => {
    const distance = Math.hypot(dot.x - x, dot.y - y)
    const outside = Math.max(0, distance - dot.r)
    const score = [outside, outside === 0 ? dot.r : 0, distance]
    const first = score.findIndex((value, part) => Math.abs(value - bestScore[part]!) > 1e-6)
    if (outside <= reach && (best === null || (first >= 0 && score[first]! < bestScore[first]!))) [best, bestScore] = [i, score]
  })
  return best
}

/** The visible part of a straight line, cut off at the top and bottom of the plot. */
export function cutLine(x1: number, y1: number, x2: number, y2: number, top: number, bottom: number) {
  const at = (y: number) => (y - y1) / (y2 - y1)
  const [a, b] = y1 === y2 ? [0, 1] : [at(top), at(bottom)].sort((p, q) => p - q) as [number, number]
  const [from, to] = [Math.max(0, a), Math.min(1, b)]
  if (from >= to || y1 < top && y2 < top || y1 > bottom && y2 > bottom) return null
  return { x1: between(x1, x2, from), y1: between(y1, y2, from), x2: between(x1, x2, to), y2: between(y1, y2, to) }
}

export interface PlacedLabel { index: number, dx: number, dy: number, anchor: 'start' | 'middle' | 'end' }

/**
 * Finds a free spot next to each dot. Labels never touch each other or leave the
 * box: then they are left out. They cover as few dots, and as little of `line`, as possible.
 */
export function placeLabels(wanted: Array<{ index: number, width: number }>, dots: Circle[], box: Box, line: ReturnType<typeof cutLine>): PlacedLabel[] {
  const HALF = 8
  const taken: Box[] = []
  const placed: PlacedLabel[] = []
  for (const { index, width } of wanted) {
    const dot = dots[index]!
    const side = dot.r + 7
    const slant = dot.r * 0.7 + 5
    const spots: Array<Omit<PlacedLabel, 'index'>> = [
      { dx: side, dy: 0, anchor: 'start' }, { dx: -side, dy: 0, anchor: 'end' },
      { dx: 0, dy: -dot.r - 12, anchor: 'middle' }, { dx: 0, dy: dot.r + 12, anchor: 'middle' },
      { dx: slant, dy: -slant - 3, anchor: 'start' }, { dx: slant, dy: slant + 3, anchor: 'start' },
      { dx: -slant, dy: -slant - 3, anchor: 'end' }, { dx: -slant, dy: slant + 3, anchor: 'end' },
    ]
    let best: { cost: number, spot: typeof spots[number], area: Box } | undefined
    for (const spot of spots) {
      const left = dot.x + spot.dx - (spot.anchor === 'end' ? width : spot.anchor === 'middle' ? width / 2 : 0)
      const area = { left, right: left + width, top: dot.y + spot.dy - HALF, bottom: dot.y + spot.dy + HALF }
      if (area.left < box.left || area.right > box.right || area.top < box.top || area.bottom > box.bottom) continue
      if (taken.some(other => area.left < other.right + 4 && area.right > other.left - 4 && area.top < other.bottom && area.bottom > other.top)) continue
      let cost = 0
      dots.forEach((other, i) => {
        const nearX = Math.min(area.right, Math.max(area.left, other.x))
        const nearY = Math.min(area.bottom, Math.max(area.top, other.y))
        if (i !== index && Math.hypot(other.x - nearX, other.y - nearY) < other.r + 2) cost += 2
      })
      if (line) {
        const heights = [area.left, area.right].map(x => between(line.y1, line.y2, (x - line.x1) / (line.x2 - line.x1 || 1)))
        if (Math.min(...heights) < area.bottom && Math.max(...heights) > area.top && area.right > line.x1 && area.left < line.x2) cost += 1
      }
      if (!best || cost < best.cost) best = { cost, spot, area }
    }
    if (!best) continue
    taken.push(best.area)
    placed.push({ index, ...best.spot })
  }
  return placed
}
