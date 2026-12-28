// Circles in circles. All circles without others inside share one scale, so
// their areas can be compared everywhere.
import { distance } from './polygon'
import type { Box, Circle } from './polygon'

export interface Bubble { size: number, inside: Bubble[] }
export interface PlacedBubble extends Circle { inside: PlacedBubble[] }

/**
 * Places circles against each other without overlap, in this order. Each goes
 * to the place against two others where `cost` is lowest. With `wall` they lie
 * between two walls, this far above and below 0, and can lean against those too.
 */
function pack(radii: number[], order: number[], cost: (circle: Circle) => number, wall = Infinity): Circle[] {
  const placed: Circle[] = []
  const pairs: Array<[Circle, Circle]> = []
  for (const i of order) {
    const r = radii[i]!
    let place: Circle = { x: 0, y: wall < Infinity ? r - wall : 0, r }
    let lowest = Infinity
    const first = placed[0]
    const options = !first ? [place] : placed.length === 1
      ? [{ x: first.r + r, y: 0, r }, { x: 0, y: first.r + r, r }]
      : pairs.flatMap(pair => against(...pair, r))
    if (wall < Infinity) options.push(...placed.flatMap(other => againstWall(other, wall - r, r)))
    for (const option of options) {
      const price = cost(option)
      if (price >= lowest || Math.abs(option.y) + r > wall * (1 + 1e-9) || placed.some(other => distance(option, other) < (other.r + r) * (1 - 1e-9))) continue
      ;[place, lowest] = [option, price]
    }
    for (const other of placed) if (distance(place, other) - other.r - r < r) pairs.push([place, other])
    placed.push(place)
  }
  const result: Circle[] = []
  order.forEach((i, k) => { result[i] = placed[k]! })
  return result
}

/** The places where a circle touches `other` and one of the walls. */
function againstWall(other: Circle, y: number, r: number): Circle[] {
  return [y, -y].flatMap((y) => {
    const aside = (other.r + r) * (other.r + r) - (y - other.y) * (y - other.y)
    return aside >= 0 ? [1, -1].map(side => ({ x: other.x + side * Math.sqrt(aside), y, r })) : []
  })
}

/** Orders to try: large ones first, and then some with a few places swapped. */
function orders(radii: number[]): number[][] {
  const bySize = radii.map((_, i) => i).sort((a, b) => radii[b]! - radii[a]! || a - b)
  // With many circles the holes are small anyway, and trying costs time.
  const tries = radii.length < 3 || radii.length > 40 ? 1 : radii.length > 12 ? 6 : 24
  return Array.from({ length: tries }, (_, k) => {
    const order = [...bySize]
    for (let i = 0; i < order.length - 1; i++) {
      const j = i + (k * (i + 3) * 7 + (k >> 2)) % Math.min(4, order.length - i)
      if (k > 0) [order[i], order[j]] = [order[j]!, order[i]!]
    }
    return order
  })
}

/** Tries all orders and keeps the result with the lowest price. */
function best<T>(options: T[], price: (option: T) => number): T {
  let choice: T = options[0]!
  let lowest = Infinity
  for (const option of options) {
    const now = price(option)
    // A hair cheaper is no reason: then a small change in the data changes everything.
    if (now >= lowest * 0.995) continue
    choice = option
    lowest = now
  }
  return choice
}

/** The two places where a circle touches both `a` and `b`. */
function against(a: Circle, b: Circle, r: number): Circle[] {
  const between = distance(a, b)
  const [toA, toB] = [a.r + r, b.r + r]
  if (between === 0 || between > toA + toB) return []
  const along = (between * between + toA * toA - toB * toB) / (2 * between)
  const aside = Math.sqrt(Math.max(0, toA * toA - along * along))
  const [x, y] = [(b.x - a.x) / between, (b.y - a.y) / between]
  return [aside, -aside].map(side => ({ x: a.x + x * along - y * side, y: a.y + y * along + x * side, r }))
}

/** The smallest circle around these circles, or a hair larger. */
export function around(circles: Circle[]): Circle {
  const first = circles[0]
  if (!first) return { x: 0, y: 0, r: 0 }
  let best = { ...first, r: Infinity }
  let { x, y } = first
  for (let step = 1; step <= 240; step++) {
    // The point farthest away, and then a bit towards it. Smaller and smaller bits.
    let [far, most] = [first, -1]
    for (const circle of circles) {
      const reach = distance({ x, y }, circle) + circle.r
      if (reach > most) [far, most] = [circle, reach]
    }
    if (most < best.r) best = { x, y, r: most }
    const away = most - far.r
    if (away <= 0) break
    const pull = most / away / (step + 1)
    x += (far.x - x) * pull
    y += (far.y - y) * pull
  }
  return best
}

const MIDDLE = { x: 0, y: 0 }
/** Packs a bit wider or higher than the box, because that sometimes ends up filling it better. */
const STRETCH = [1, 1.25, 0.8, 1.6, 0.6, 2.4, 0.4]
/** How far the walls are from the middle, compared with the largest circle. */
const WALLS = [1.001, 1.1, 1.2, 1.35, 1.5, 1.7, 2, 2.4, 3]

/** How large these circles can be in the box, and where its corner is then. */
function fit(packed: Circle[], box: Box): { packed: Circle[], scale: number, left: number, top: number } {
  const left = Math.min(...packed.map(({ x, r }) => x - r))
  const top = Math.min(...packed.map(({ y, r }) => y - r))
  const wide = Math.max(...packed.map(({ x, r }) => x + r)) - left
  const high = Math.max(...packed.map(({ y, r }) => y + r)) - top
  const scale = Math.min(box.width / wide, box.height / high)
  return { packed, scale, left: left - (box.width / scale - wide) / 2, top: top - (box.height / scale - high) / 2 }
}

/** Fills `box` with these bubbles. `gap` is the space between them in pixels. */
export function bubbles(list: Bubble[], box: Box, gap: number): PlacedBubble[] {
  if (list.length === 0) return []

  function place(bubble: Bubble, space: number): PlacedBubble {
    if (bubble.inside.length === 0) return { x: 0, y: 0, r: Math.sqrt(bubble.size), inside: [] }
    const inside = bubble.inside.map(child => place(child, space))
    const radii = inside.map(child => child.r + space / 2)
    const { packed, edge } = best(orders(radii).map((order) => {
      const packed = pack(radii, order, circle => distance(circle, MIDDLE) + circle.r)
      return { packed, edge: around(packed) }
    }), option => option.edge.r)
    return {
      x: 0, y: 0, r: edge.r + space,
      inside: inside.map((child, i) => ({ ...child, x: packed[i]!.x - edge.x, y: packed[i]!.y - edge.y })),
    }
  }

  let placed: PlacedBubble[] = []
  let result = { packed: [] as Circle[], scale: 0, left: 0, top: 0 }
  // How large the gap is depends on the scale, and the scale on the gap.
  for (let round = 0; round < 3; round++) {
    const space = result.scale > 0 ? gap / result.scale : 0
    placed = list.map(bubble => place(bubble, space))
    const radii = placed.map(({ r }) => r + space / 2)
    const options = orders(radii).flatMap(order => STRETCH.map((stretch) => {
      const [wide, high] = [box.width * stretch, box.height / stretch]
      return fit(pack(radii, order, ({ x, y, r }) => Math.max((Math.abs(x) + r) / wide, (Math.abs(y) + r) / high) + (x * x / (wide * wide) + y * y / (high * high)) / 4), box)
    }))
    // A box that is much wider than high (or the other way around) works better as a row between two walls.
    const isWide = box.width > box.height
    const long = Math.max(box.width, box.height) / Math.min(box.width, box.height)
    if (long > 1.2 && radii.length > 2) {
      for (const order of orders(radii)) {
        for (const wall of WALLS) {
          const row = pack(radii, order, ({ x, y, r }) => Math.abs(x) + r + Math.abs(y) / 50, Math.max(...radii) * wall)
          options.push(fit(isWide ? row : row.map(({ x, y, r }) => ({ x: y, y: x, r })), box))
        }
      }
    }
    result = best(options, option => 1 / option.scale)
  }
  const { scale, left, top } = result
  placed.forEach((bubble, i) => { [bubble.x, bubble.y] = [result.packed[i]!.x, result.packed[i]!.y] })

  const inPixels = (bubble: PlacedBubble, x: number, y: number): PlacedBubble => {
    const [cx, cy] = [x + bubble.x * scale, y + bubble.y * scale]
    return { x: cx, y: cy, r: bubble.r * scale, inside: bubble.inside.map(child => inPixels(child, cx, cy)) }
  }
  return placed.map(bubble => inPixels(bubble, box.x - left * scale, box.y - top * scale))
}
