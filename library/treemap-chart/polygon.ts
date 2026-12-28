// Convex shapes: polygons that run clockwise, and circles. No Vue and no browser.
// Only + − × ÷ and square roots, so the server and every browser get the same digits.

export interface Point { x: number, y: number }
export interface Circle extends Point { r: number }
export type Shape = Point[] | Circle
export interface Box { x: number, y: number, width: number, height: number }

export const isCircle = (shape: Shape): shape is Circle => !Array.isArray(shape)

export const boxPolygon = ({ x, y, width, height }: Box): Point[] =>
  [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]

export function boxOf(shape: Shape): Box {
  if (isCircle(shape)) return { x: shape.x - shape.r, y: shape.y - shape.r, width: shape.r * 2, height: shape.r * 2 }
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y } of shape) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)]
  return shape.length > 0 ? { x: left, y: top, width: right - left, height: bottom - top } : { x: 0, y: 0, width: 0, height: 0 }
}

/** The area and the point where it would balance on a pin. */
export function measure(shape: Shape): { area: number, centre: Point } {
  if (isCircle(shape)) return { area: Math.PI * shape.r * shape.r, centre: { x: shape.x, y: shape.y } }
  const first = shape[0]
  if (!first) return { area: 0, centre: { x: 0, y: 0 } }
  let [twice, x, y] = [0, 0, 0]
  for (let i = 1; i < shape.length - 1; i++) {
    const [ax, ay] = [shape[i]!.x - first.x, shape[i]!.y - first.y]
    const [bx, by] = [shape[i + 1]!.x - first.x, shape[i + 1]!.y - first.y]
    const part = ax * by - ay * bx
    twice += part
    x += part * (ax + bx)
    y += part * (ay + by)
  }
  return { area: twice / 2, centre: twice > 1e-9 ? { x: first.x + x / (3 * twice), y: first.y + y / (3 * twice) } : { ...first } }
}

/** About the radius of the largest circle that fits. Never more than that. */
export function thickness(shape: Shape): number {
  if (isCircle(shape)) return shape.r
  let around = 0
  shape.forEach((point, i) => { around += distance(point, shape[(i + 1) % shape.length]!) })
  return around > 0 ? measure(shape).area / around : 0
}

export function distance(a: Point, b: Point): number {
  const [x, y] = [a.x - b.x, a.y - b.y]
  return Math.sqrt(x * x + y * y)
}

/** Keeps the side where a·x + b·y <= c. */
function cut(polygon: Point[], a: number, b: number, c: number): Point[] {
  const past = polygon.map(({ x, y }) => a * x + b * y - c)
  if (past.every(value => value <= 1e-9)) return polygon
  const kept: Point[] = []
  polygon.forEach((point, i) => {
    const j = (i + 1) % polygon.length
    const [now, then] = [past[i]!, past[j]!]
    if (now <= 0) kept.push(point)
    if ((now < 0 && then > 0) || (now > 0 && then < 0)) {
      const t = now / (now - then)
      kept.push({ x: point.x + (polygon[j]!.x - point.x) * t, y: point.y + (polygon[j]!.y - point.y) * t })
    }
  })
  return kept.length > 2 ? kept : []
}

/** The part of `polygon` that is at least `by` inside every side of `edge`. */
export function within(polygon: Point[], edge: Point[], by = 0): Point[] {
  let left = polygon
  for (let i = 0; i < edge.length && left.length > 0; i++) {
    const [p, q] = [edge[i]!, edge[(i + 1) % edge.length]!]
    const long = distance(p, q)
    if (long < 1e-6) continue
    const [a, b] = [(q.y - p.y) / long, (p.x - q.x) / long]
    left = cut(left, a, b, a * p.x + b * p.y - by)
  }
  return left
}

export function contains(shape: Shape, point: Point, by = 0): boolean {
  if (isCircle(shape)) return distance(shape, point) <= shape.r - by
  return shape.length > 2 && shape.every((p, i) => {
    const q = shape[(i + 1) % shape.length]!
    const long = distance(p, q)
    return long < 1e-6 || ((q.x - p.x) * (point.y - p.y) - (q.y - p.y) * (point.x - p.x)) / long >= by
  })
}

/** Moves and stretches a shape, the way that turns box `from` into box `to`. Circles stay round. */
export function moveWith(shape: Shape, from: Box, to: Box): Shape {
  const wide = from.width > 0 ? to.width / from.width : 0
  const high = from.height > 0 ? to.height / from.height : 0
  const place = ({ x, y }: Point) => ({ x: to.x + (x - from.x) * wide, y: to.y + (y - from.y) * high })
  return isCircle(shape) ? { ...place(shape), r: shape.r * Math.min(wide, high) } : shape.map(place)
}

export function scale(shape: Shape, by: number, { x, y }: Point): Shape {
  const place = (point: Point) => ({ x: x + (point.x - x) * by, y: y + (point.y - y) * by })
  return isCircle(shape) ? { ...place(shape), r: shape.r * by } : shape.map(place)
}

// Points on a circle by turning one step again and again: cos and sin differ between browsers.
const [STEP_X, STEP_Y] = [0.9807852804032304, 0.19509032201612825]
function asPolygon(shape: Shape): Point[] {
  if (!isCircle(shape)) return shape
  let [x, y] = [0, -1]
  return Array.from({ length: 32 }, () => {
    const point = { x: shape.x + x * shape.r, y: shape.y + y * shape.r }
    ;[x, y] = [x * STEP_X - y * STEP_Y, x * STEP_Y + y * STEP_X]
    return point
  })
}

/** Between two shapes. All sides of both take part, so it stays convex and never folds. */
export function morph(a: Shape, b: Shape, t: number): Shape {
  if (t <= 0) return a
  if (t >= 1) return b
  const mix = (from: number, to: number) => from + (to - from) * t
  if (isCircle(a) && isCircle(b)) return { x: mix(a.x, b.x), y: mix(a.y, b.y), r: mix(a.r, b.r) }
  const [p, q] = [fromTop(asPolygon(a)), fromTop(asPolygon(b))]
  if (p.length === 0 || q.length === 0) return p.length > 0 ? p : q
  const points: Point[] = []
  let [i, j] = [0, 0]
  while (i < p.length || j < q.length) {
    const [here, there] = [p[i % p.length]!, q[j % q.length]!]
    points.push({ x: mix(here.x, there.x), y: mix(here.y, there.y) })
    const [nextP, nextQ] = [p[(i + 1) % p.length]!, q[(j + 1) % q.length]!]
    const [ax, ay, bx, by] = [nextP.x - here.x, nextP.y - here.y, nextQ.x - there.x, nextQ.y - there.y]
    // Which side turns first? Sides in the same direction go together.
    const turn = ax * by - ay * bx
    const same = Math.abs(turn) <= 1e-9 * (Math.abs(ax) + Math.abs(ay)) * (Math.abs(bx) + Math.abs(by))
    if (i >= p.length) j++
    else if (j >= q.length) i++
    else if (same) [i, j] = [i + 1, j + 1]
    else if (turn > 0) i++
    else j++
  }
  return points
}

/** Between two versions of one shape: every corner goes straight to its new place. */
export function mixCorners(a: Shape, b: Shape, t: number): Shape {
  if (isCircle(a) || isCircle(b)) return morph(a, b, t)
  return a.map(({ x, y }, i) => ({ x: x + (b[i]!.x - x) * t, y: y + (b[i]!.y - y) * t }))
}

/** The same polygon, from its highest point (the leftmost of those) on. */
function fromTop(polygon: Point[]): Point[] {
  let first = 0
  polygon.forEach(({ x, y }, i) => {
    const top = polygon[first]!
    if (y < top.y - 1e-9 || (y <= top.y + 1e-9 && x < top.x)) first = i
  })
  return [...polygon.slice(first), ...polygon.slice(0, first)]
}

const round = (value: number) => Math.round(value * 100) / 100

/**
 * The `d` of a shape with soft corners: a smaller polygon with a round pen of
 * `radius` around it. Very short sides disappear in the corners.
 */
export function shapePath(shape: Shape, radius: number): string {
  if (isCircle(shape)) {
    const r = round(shape.r)
    return r > 0 ? `M${round(shape.x - shape.r)},${round(shape.y)}a${r},${r} 0 1 1 ${r * 2},0a${r},${r} 0 1 1 ${-r * 2},0Z` : ''
  }
  if (shape.length < 3) return ''
  const pen = Math.min(radius, thickness(shape) * 0.9)
  const core = pen > 0.05 ? within(shape, shape, pen) : []
  if (core.length < 3) return `M${shape.map(({ x, y }) => `${round(x)},${round(y)}`).join('L')}Z`
  let d = ''
  core.forEach((point, i) => {
    const next = core[(i + 1) % core.length]!
    const long = distance(point, next)
    if (long < 0.01) return
    const [x, y] = [(next.y - point.y) / long * pen, (point.x - next.x) / long * pen]
    const start = `${round(point.x + x)},${round(point.y + y)}`
    d += `${d ? `A${round(pen)},${round(pen)} 0 0 1 ` : 'M'}${start}L${round(next.x + x)},${round(next.y + y)}`
  })
  const start = d.slice(1, d.indexOf('L'))
  return d ? `${d}A${round(pen)},${round(pen)} 0 0 1 ${start}Z` : ''
}
