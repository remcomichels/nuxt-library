// From longitude and latitude to shapes in pixels. No Vue and no browser, so it
// also runs on the server.
import { BORDERS, COUNTRIES } from '../_shared/world'

type Point = [number, number]
export interface Shape {
  code: string
  name: string
  /** Part of the chosen region. Others are only there as surroundings. */
  inside: boolean
  d: string
  /** Outlines and holes, in pixels. */
  rings: Point[][]
  /** The middle of the largest piece. */
  x: number
  y: number
  /** Left, top, right, bottom. */
  box: [number, number, number, number]
}

// `middle` is the longitude that stands upright. `around` are places that must be in view.
const REGIONS: Record<string, { letter: string, middle: number, around: Point[] }> = {
  'world': { letter: '', middle: 11, around: BORDERS.flat() },
  'europe': { letter: 'E', middle: 14, around: [[-24.5, 65.5], [28, 71.5], [24, 34.5], [-9.5, 37], [45, 47], [45, 60]] },
  'asia': { letter: 'A', middle: 88, around: [[26, 40], [36, 31], [44, 12], [104, 58], [145, 44], [141, -9], [96, -8]] },
  'africa': { letter: 'F', middle: 18, around: [[-17.8, 15], [10, 37.6], [51.6, 11], [50.6, -15], [20, -35]] },
  'north-america': { letter: 'N', middle: -95, around: [[-168.5, 66], [-164, 54], [-52, 47], [-18, 78], [-32, 83.8], [-80, 7], [-60, 10]] },
  'south-america': { letter: 'S', middle: -60, around: [[-81.5, -5], [-72, 12.7], [-34.5, -7], [-68, -56]] },
  'oceania': { letter: 'O', middle: 146, around: [[112.5, -25], [141, 0], [180, -17], [179, -38], [168, -47.5]] },
}
const regionOf = (name: string) => REGIONS[name] ?? REGIONS.world!

/** Equal Earth: every country has its true size compared to the others (Šavrič, Patterson and Jenny, 2018). */
function project([longitude, latitude]: Point, middle: number): Point {
  const angle = Math.asin(Math.sqrt(3) / 2 * Math.sin(latitude * Math.PI / 180))
  const a2 = angle * angle
  const a6 = a2 ** 3
  const [k1, k2, k3, k4] = [1.340264, -0.081106, 0.000893, 0.003796]
  return [
    (longitude - middle) * Math.PI / 180 * Math.cos(angle) * 2 / Math.sqrt(3) / (k1 + 3 * k2 * a2 + a6 * (7 * k3 + 9 * k4 * a2)),
    -angle * (k1 + k2 * a2 + a6 * (k3 + k4 * a2)),
  ]
}

function boxOf(points: Point[]): [number, number, number, number] {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of points) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return [left, top, right, bottom]
}

const frames = new Map<string, [number, number, number, number]>()
function frameOf(name: string) {
  const { middle, around } = regionOf(name)
  if (!frames.has(name)) frames.set(name, boxOf(around.map(place => project(place, middle))))
  return frames.get(name)!
}

/** Width divided by height of a region. */
export function ratioOf(region: string): number {
  const [left, top, right, bottom] = frameOf(region)
  return Math.round((right - left) / (bottom - top) * 1000) / 1000
}

/** Leaves out points closer than `space` to the one before. Never the ends, so neighbours keep fitting. */
function thin(points: Point[], space: number): Point[] {
  let last = points[0]!
  return points.filter((point, i) => {
    if (i > 0 && i < points.length - 1 && Math.hypot(point[0] - last[0], point[1] - last[1]) < space) return false
    last = point
    return true
  })
}

function joined(numbers: number[], borderOf: (n: number) => Point[]): Point[] {
  const points = numbers.flatMap(n => n < 0 ? [...borderOf(~n)].reverse() : borderOf(n))
  // Where two borders meet, the same point is there twice. The last is the first again.
  return points.filter((point, i) => {
    const before = points.at(i - 1)!
    return point[0] !== before[0] || point[1] !== before[1]
  })
}

/** Cuts off what is outside the picture, one side at a time. */
function cut(ring: Point[], width: number, height: number): Point[] {
  const sides: Array<[0 | 1, number, 1 | -1]> = [[0, 0, 1], [0, width, -1], [1, 0, 1], [1, height, -1]]
  return sides.reduce((points, [axis, edge, sign]) => points.flatMap((point, i) => {
    const before = points.at(i - 1)!
    const isIn = (point[axis] - edge) * sign >= 0
    if (isIn === ((before[axis] - edge) * sign >= 0)) return isIn ? [point] : []
    const part = (edge - before[axis]) / (point[axis] - before[axis])
    const other = before[1 - axis]! + (point[1 - axis]! - before[1 - axis]!) * part
    const crossing: Point = axis === 0 ? [edge, other] : [other, edge]
    return isIn ? [crossing, point] : [crossing]
  }), ring)
}

/**
 * Moves an outline inwards, which leaves real empty space between neighbours.
 * Outlines run clockwise and holes the other way, so a hole grows.
 */
function shrink(ring: Point[], by: number): Point[] {
  return ring.map((point, i) => {
    const before = ring.at(i - 1)!
    const after = ring[(i + 1) % ring.length]!
    const a = Math.hypot(point[0] - before[0], point[1] - before[1]) || 1
    const b = Math.hypot(after[0] - point[0], after[1] - point[1]) || 1
    // The inward directions of both sides, added up.
    const x = -(point[1] - before[1]) / a - (after[1] - point[1]) / b
    const y = (point[0] - before[0]) / a + (after[0] - point[0]) / b
    // Further in a sharp corner, but never more than twice as far.
    const push = by * 2 / Math.max(1, x * x + y * y)
    return [point[0] + x * push, point[1] + y * push]
  })
}

const areaOf = (ring: Point[]) => ring.reduce((sum, point, i) => {
  const before = ring.at(i - 1)!
  return sum + before[0] * point[1] - point[0] * before[1]
}, 0) / 2

/** Halfway the widest part at half the height: always inside, also for a crescent. */
function middleOf(ring: Point[]): Point {
  const [, top, , bottom] = boxOf(ring)
  const y = (top + bottom) / 2
  const crossings = ring.flatMap((point, i) => {
    const before = ring.at(i - 1)!
    return (point[1] > y) === (before[1] > y) ? [] : [before[0] + (y - before[1]) / (point[1] - before[1]) * (point[0] - before[0])]
  }).sort((a, b) => a - b)
  let [from, to] = [crossings[0] ?? ring[0]![0], crossings[1] ?? ring[0]![0]]
  for (let i = 2; i + 1 < crossings.length; i += 2) if (crossings[i + 1]! - crossings[i]! > to - from) [from, to] = [crossings[i]!, crossings[i + 1]!]
  return [(from + to) / 2, y]
}

const short = (value: number) => Math.round(value * 10) / 10
/** The `d` of a shape, as steps from point to point: that is the shortest text. */
function pathOf(rings: Point[][]): string {
  return rings.map((ring) => {
    let [x, y] = [0, 0]
    return ring.map((point, i) => {
      const [dx, dy] = [short(point[0] - x), short(point[1] - y)]
      x = short(x + dx)
      y = short(y + dy)
      if (i === 0) return `M${dx},${dy}l`
      return dx === 0 && dy === 0 ? '' : `${dx},${dy} `
    }).join('').trimEnd() + 'z'
  }).join('')
}

/** Every country that is in the picture, fitted in `width` × `height` pixels. */
export function drawMap(region: string, width: number, height: number, gap: number): Shape[] {
  const { letter, middle } = regionOf(region)
  const [left, top, right, bottom] = frameOf(region)
  const scale = Math.max(0.001, Math.min(width / (right - left), height / (bottom - top)))
  const [x0, y0] = [(width - (left + right) * scale) / 2, (height - (top + bottom) * scale) / 2]
  // Only the borders that are needed, once per side of the date line.
  const drawn = new Map<string, Point[]>()
  const outline = (numbers: number[], space: number) => {
    // A region sees a country from the nearest side. The whole outline turns, so it stays in one piece.
    const start = BORDERS[numbers[0]! < 0 ? ~numbers[0]! : numbers[0]!]![0]![0]
    const turn = letter === '' ? 0 : Math.round((start - middle) / 360) * 360
    return joined(numbers, (n) => {
      const key = `${n} ${turn} ${space}`
      if (!drawn.has(key)) {
        drawn.set(key, thin(BORDERS[n]!.map((place) => {
          const [x, y] = project([place[0] - turn, place[1]], middle)
          return [x0 + x * scale, y0 + y * scale]
        }), space))
      }
      return drawn.get(key)!
    })
  }

  return COUNTRIES.flatMap(({ code, name, regions, rings }) => {
    const pieces = rings.flatMap((numbers) => {
      let ring = outline(numbers, 0.8)
      if (ring.length < 5) ring = outline(numbers, 0)
      if (letter !== '') ring = cut(ring, width, height)
      if (ring.length < 3) return []
      const [l, t, r, b] = boxOf(ring)
      return [shrink(ring, Math.min(gap / 2, Math.min(r - l, b - t) * 0.12))]
    })
    if (pieces.length === 0) return []
    const [x, y] = middleOf(pieces.reduce((largest, ring) => areaOf(ring) > areaOf(largest) ? ring : largest))
    return [{ code, name, inside: regions.includes(letter), d: pathOf(pieces), rings: pieces, x, y, box: boxOf(pieces.flat()) }]
  })
}

function contains(shape: Shape, x: number, y: number): boolean {
  let inside = false
  for (const ring of shape.rings) {
    let before = ring.at(-1)!
    for (const point of ring) {
      if ((point[1] > y) !== (before[1] > y) && x < (before[0] - point[0]) * (y - point[1]) / (before[1] - point[1]) + point[0]) inside = !inside
      before = point
    }
  }
  return inside
}

function distance(shape: Shape, x: number, y: number): number {
  let best = Infinity
  for (const ring of shape.rings) {
    let [bx, by] = ring.at(-1)!
    for (const [px, py] of ring) {
      const [dx, dy] = [px - bx, py - by]
      const part = Math.min(1, Math.max(0, ((x - bx) * dx + (y - by) * dy) / (dx * dx + dy * dy || 1)))
      best = Math.min(best, Math.hypot(x - bx - dx * part, y - by - dy * part));
      [bx, by] = [px, py]
    }
  }
  return best
}

/** The country at a place. Just beside a coast counts too. Next to a tiny one, the tiny one wins. */
export function countryAt(shapes: Shape[], x: number, y: number): Shape | null {
  const near = shapes.filter(({ inside, box }) => inside && x > box[0] - 14 && x < box[2] + 14 && y > box[1] - 14 && y < box[3] + 14)
  const hit = near.find(shape => contains(shape, x, y))
  const isTiny = ({ box }: Shape) => Math.max(box[2] - box[0], box[3] - box[1]) < 6
  if (hit && isTiny(hit)) return hit
  const closest = (hit ? near.filter(isTiny) : near)
    .map(shape => ({ shape, away: distance(shape, x, y) }))
    .filter(({ away }) => away <= (hit ? 2 : 14))
    .sort((a, b) => a.away - b.away)[0]
  return closest?.shape ?? hit ?? null
}
