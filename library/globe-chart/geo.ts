// From longitude and latitude to pixels: a globe seen from far away, a flat map
// and everything in between. No Vue and no browser, so it also runs on the server.
import { BORDERS, COUNTRIES } from '../_shared/world'

export type Place = [longitude: number, latitude: number]
type Vector = [x: number, y: number, z: number]

/** What draws the shapes: a canvas, a Path2D, or `pathPen` for an SVG. */
export interface Pen {
  moveTo: (x: number, y: number) => void
  lineTo: (x: number, y: number) => void
  closePath: () => void
}

export interface View {
  /** The size of the picture, in pixels. */
  width: number
  height: number
  /** The place in the middle of the globe. */
  lng: number
  lat: number
  /** Degrees the axis leans to the right. */
  tilt: number
  /** 0 is the globe, 1 the flat map. */
  unfold: number
  zoom: number
  /** The middle of the flat map, counted from the middle of the world. */
  panX: number
  panY: number
  /** The part of the picture that the globe or map fills. */
  fill: number
}

export interface Camera {
  /** Pixels per unit. The globe has a radius of 1. */
  scale: number
  x: number
  y: number
  /** 1 is a whole globe. Less is a piece of a larger one, until it is flat. */
  bend: number
  /** How much of the flat map is mixed in. */
  flat: number
  /** Turns a place on the globe, row by row. */
  matrix: number[]
  panX: number
  panY: number
}

const RADIANS = Math.PI / 180
/** The longitude in the middle of the flat map. The outlines are cut on the other side, through the sea. */
export const MIDDLE = 11
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const ease = (t: number) => t * t * (3 - 2 * t)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** The shortest way round, from -180 to 180. */
export const shortest = (degrees: number): number => ((degrees % 360) + 540) % 360 - 180

const [K1, K2, K3, K4] = [1.340264, -0.081106, 0.000893, 0.003796]
/** Equal Earth: every country has its true size compared to the others (Šavrič, Patterson and Jenny, 2018). */
function flatten(lng: number, lat: number): [number, number] {
  const angle = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat))
  const a2 = angle * angle
  const a6 = a2 ** 3
  return [
    lng * Math.cos(angle) * 2 / Math.sqrt(3) / (K1 + 3 * K2 * a2 + a6 * (7 * K3 + 9 * K4 * a2)),
    angle * (K1 + K2 * a2 + a6 * (K3 + K4 * a2)),
  ]
}
/** Half the width and height of the flat map. */
export const HALF_WIDTH = flatten(Math.PI, 0)[0]
export const HALF_HEIGHT = flatten(0, Math.PI / 2)[1]

/** Width divided by height of the picture. */
export const ratioOf = (unfold: number): number => Math.round(mix(1, HALF_WIDTH / HALF_HEIGHT, ease(clamp(unfold, 0, 1))) * 1000) / 1000

export function cameraOf(view: View): Camera {
  const unfold = clamp(view.unfold, 0, 1)
  // First the globe opens and turns upright, then the flat map takes over.
  const turned = 1 - ease(Math.min(1, unfold * 2))
  const flat = ease(clamp(unfold * 2 - 1, 0, 1))
  const bend = Math.max(1e-4, 1 - unfold)
  const lng = shortest(view.lng - MIDDLE) * RADIANS * turned
  const lat = view.lat * RADIANS * turned
  const tilt = view.tilt * RADIANS * turned
  const [sinA, cosA, sinB, cosB, sinC, cosC] = [Math.sin(lng), Math.cos(lng), Math.sin(lat), Math.cos(lat), Math.sin(tilt), Math.cos(tilt)]
  // Around the axis, then towards you, then leaning.
  const across: Vector = [cosA, 0, -sinA]
  const up: Vector = [-sinA * sinB, cosB, -cosA * sinB]
  const matrix = [
    ...across.map((value, i) => value * cosC + up[i]! * sinC),
    ...up.map((value, i) => value * cosC - across[i]! * sinC),
    sinA * cosB, sinB, cosA * cosB,
  ]
  // How far the surface reaches while it opens.
  const wide = bend > 0.5 ? 1 / bend : Math.sin(Math.PI * bend) / bend
  const high = mix(Math.sin(Math.PI / 2 * bend) / bend, 1 / bend, 1 - (1 - turned) ** 5)
  const scale = Math.max(1e-3, Math.min(view.width / 2 / mix(wide, HALF_WIDTH, flat), view.height / 2 / mix(high, HALF_HEIGHT, flat)) * view.fill) * view.zoom
  return { scale, x: view.width / 2, y: view.height / 2, bend, flat, matrix, panX: view.panX * flat, panY: view.panY * flat }
}

const turn = (m: number[], [x, y, z]: Vector): Vector => [
  m[0]! * x + m[1]! * y + m[2]! * z, m[3]! * x + m[4]! * y + m[5]! * z, m[6]! * x + m[7]! * y + m[8]! * z,
]
const turnBack = (m: number[], [x, y, z]: Vector): Vector => [
  m[0]! * x + m[3]! * y + m[6]! * z, m[1]! * x + m[4]! * y + m[7]! * z, m[2]! * x + m[5]! * y + m[8]! * z,
]
/** Where a place is on a globe that is partly unrolled. */
const onSphere = (lng: number, lat: number, bend: number): Vector =>
  [Math.sin(lng * bend) * Math.cos(lat * bend), Math.sin(lat * bend), Math.cos(lng * bend) * Math.cos(lat * bend)]

/** Past the middle everything is in front, so nothing is cut off any more. */
const isOpen = (camera: Camera) => camera.bend <= 0.5

/** Places that are drawn every frame. What doesn't change is worked out once. */
class Points {
  readonly count: number
  private readonly lng: Float64Array
  private readonly lat: Float64Array
  private readonly sphere: Float64Array
  private readonly map: Float64Array
  /** On the globe, with z towards you. */
  readonly turned: Float64Array
  /** In pixels. */
  readonly x: Float64Array
  readonly y: Float64Array

  constructor(places: Place[]) {
    this.count = places.length
    this.lng = Float64Array.from(places, ([lng]) => (lng - MIDDLE) * RADIANS)
    this.lat = Float64Array.from(places, ([, lat]) => lat * RADIANS)
    this.sphere = Float64Array.from(places.flatMap((_, i) => onSphere(this.lng[i]!, this.lat[i]!, 1)))
    this.map = Float64Array.from(places.flatMap((_, i) => flatten(this.lng[i]!, this.lat[i]!)))
    this.turned = new Float64Array(places.length * 3)
    this.x = new Float64Array(places.length)
    this.y = new Float64Array(places.length)
  }

  project({ matrix, bend, flat, scale, x, y, panX, panY }: Camera): void {
    const [a, b, c, d, e, f, g, h, k] = matrix as [number, number, number, number, number, number, number, number, number]
    const { sphere, turned, map } = this
    for (let i = 0, j = 0; i < this.count; i++, j += 3) {
      let [px, py, pz] = [sphere[j]!, sphere[j + 1]!, sphere[j + 2]!]
      if (bend < 1) {
        const [lng, lat] = [this.lng[i]! * bend, this.lat[i]! * bend]
        const cos = Math.cos(lat)
        px = Math.sin(lng) * cos
        py = Math.sin(lat)
        pz = Math.cos(lng) * cos
      }
      const tx = turned[j] = a * px + b * py + c * pz
      const ty = turned[j + 1] = d * px + e * py + f * pz
      turned[j + 2] = g * px + h * py + k * pz
      this.x[i] = x + scale * (tx / bend * (1 - flat) + map[i * 2]! * flat - panX)
      this.y[i] = y - scale * (ty / bend * (1 - flat) + map[i * 2 + 1]! * flat - panY)
    }
  }
}

/** How far between point `a` in front and point `b` behind the edge of the globe is. */
function edgeBetween(turned: Float64Array, a: number, b: number): number {
  const [za, zb] = [turned[a * 3 + 2]!, turned[b * 3 + 2]!]
  const t = za / (za - zb)
  return Math.atan2(mix(turned[a * 3 + 1]!, turned[b * 3 + 1]!, t), mix(turned[a * 3]!, turned[b * 3]!, t))
}

const STEP = 0.05
/**
 * Draws a closed outline. The part behind the globe is pushed out to the edge,
 * so the outline follows the edge there and stays closed.
 */
function traceRing(pen: Pen, points: Points, ring: Int32Array, camera: Camera): void {
  const { x, y, turned } = points
  const last = ring.length - 1
  let front = 0
  if (isOpen(camera)) front = ring.length
  else for (const i of ring) if (turned[i * 3 + 2]! >= 0) front++
  if (front === 0) return
  if (front === ring.length) {
    pen.moveTo(x[ring[0]!]!, y[ring[0]!]!)
    for (let i = 1; i <= last; i++) pen.lineTo(x[ring[i]!]!, y[ring[i]!]!)
    return pen.closePath()
  }

  const radius = camera.scale / camera.bend
  let started = false
  const to = (px: number, py: number) => {
    if (started) pen.lineTo(px, py)
    else pen.moveTo(px, py)
    started = true
  }
  let angle = 0
  const toEdge = (next: number) => {
    angle = next
    to(camera.x + Math.cos(next) * radius, camera.y - Math.sin(next) * radius)
  }
  const along = (next: number) => {
    const from = angle
    const way = shortest((next - from) / RADIANS) * RADIANS
    const steps = Math.ceil(Math.abs(way) / STEP)
    for (let i = 1; i <= steps; i++) toEdge(from + way * i / steps)
  }
  const angleOf = (i: number) => Math.atan2(turned[i * 3 + 1]!, turned[i * 3]!)

  let before = ring[last]!
  let wasFront = turned[before * 3 + 2]! >= 0
  if (!wasFront) toEdge(angleOf(before))
  for (const i of ring) {
    const isFront = turned[i * 3 + 2]! >= 0
    if (wasFront && !isFront) toEdge(edgeBetween(turned, before, i))
    if (!wasFront && isFront) along(edgeBetween(turned, i, before))
    if (isFront) to(x[i]!, y[i]!)
    else along(angleOf(i))
    before = i
    wasFront = isFront
  }
  pen.closePath()
}

/** Draws an open line. The part behind the globe is left out. */
function traceLine(pen: Pen, points: Points, from: number, to: number, camera: Camera): void {
  const { x, y, turned } = points
  const open = isOpen(camera)
  const radius = camera.scale / camera.bend
  let wasFront = false
  for (let i = from; i < to; i++) {
    const isFront = open || turned[i * 3 + 2]! >= 0
    if (i > from && isFront !== wasFront) {
      const angle = isFront ? edgeBetween(turned, i, i - 1) : edgeBetween(turned, i - 1, i)
      const [px, py] = [camera.x + Math.cos(angle) * radius, camera.y - Math.sin(angle) * radius]
      if (isFront) pen.moveTo(px, py)
      else pen.lineTo(px, py)
      wasFront = isFront
    }
    if (isFront) {
      if (i === from) pen.moveTo(x[i]!, y[i]!)
      else pen.lineTo(x[i]!, y[i]!)
    }
    wasFront = isFront
  }
}

/** Some borders are straight for thousands of kilometres. With points in between, they bend along with the globe. */
const LINES_OF_WORLD: Place[][] = BORDERS.map(border => border.flatMap((point, i) => {
  const before = border[i - 1]
  if (!before) return [point]
  const parts = Math.max(1, Math.ceil(Math.hypot(point[0] - before[0], point[1] - before[1]) / 3))
  return Array.from({ length: parts }, (_, j): Place => [mix(before[0], point[0], (j + 1) / parts), mix(before[1], point[1], (j + 1) / parts)])
}))
// All borders in one list, and per country which points its outlines have.
const starts: number[] = []
let total = 0
for (const border of LINES_OF_WORLD) {
  starts.push(total)
  total += border.length
}
const ALL: Place[] = LINES_OF_WORLD.flat()
const WORLD = new Points(ALL)

export interface Land {
  code: string
  name: string
  /** The middle of the largest piece. */
  middle: Place
  rings: Int32Array[]
  places: Place[][]
}

/** Halfway the widest part at half the height: always inside, also for a crescent. */
function middleOf(ring: Place[]): Place {
  const lats = ring.map(place => place[1])
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2
  const crossings = ring.flatMap((point, i) => {
    const before = ring.at(i - 1)!
    return (point[1] > lat) === (before[1] > lat) ? [] : [before[0] + (lat - before[1]) / (point[1] - before[1]) * (point[0] - before[0])]
  }).sort((a, b) => a - b)
  let [from, to] = [crossings[0]!, crossings[1]!]
  for (let i = 2; i + 1 < crossings.length; i += 2) if (crossings[i + 1]! - crossings[i]! > to - from) [from, to] = [crossings[i]!, crossings[i + 1]!]
  return [(from + to) / 2, lat]
}
const areaOf = (ring: Place[]) => Math.abs(ring.reduce((sum, point, i) => {
  const before = ring.at(i - 1)!
  return sum + (before[0] * point[1] - point[0] * before[1]) * Math.cos(point[1] * RADIANS)
}, 0))

export const LANDS: Land[] = COUNTRIES.map(({ code, name, rings }) => {
  const lists = rings.map(numbers => numbers.flatMap((n) => {
    const border = n < 0 ? ~n : n
    const points = LINES_OF_WORLD[border]!.map((_, i) => starts[border]! + i)
    if (n < 0) points.reverse()
    // Where two borders meet, the same point is there twice. The last is the first again.
    return points.slice(0, -1)
  }))
  const places = lists.map(list => list.map(i => ALL[i]!))
  return { code, name, middle: middleOf(places.reduce((a, b) => areaOf(b) > areaOf(a) ? b : a)), rings: lists.map(list => Int32Array.from(list)), places }
})
/** Borders between two countries. Coasts are not in here: drawing those would wear small islands away. */
const INNER = (() => {
  const used = new Map<number, number>()
  for (const n of COUNTRIES.flatMap(({ rings }) => rings.flat())) used.set(n < 0 ? ~n : n, (used.get(n < 0 ? ~n : n) ?? 0) + 1)
  return [...used].filter(([, times]) => times > 1).map(([border]) => [starts[border]!, starts[border]! + LINES_OF_WORLD[border]!.length] as const)
})()

const range = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step)
const LINES: Place[][] = [
  ...range(-150, 180, 30).map(lng => range(-90, 90, 3).map((lat): Place => [lng, lat])),
  ...range(-60, 60, 30).map(lat => range(-180, 180, 3).map((lng): Place => [MIDDLE + lng, lat])),
]
const GRATICULE = new Points(LINES.flat())
/** All around the flat map. On the globe this is one line at the back, where it opens. */
const AROUND = new Points([
  ...range(-90, 87, 3).map((lat): Place => [MIDDLE - 180, lat]),
  ...range(-180, 177, 3).map((lng): Place => [MIDDLE + lng, 90]),
  ...range(-90, 87, 3).map((lat): Place => [MIDDLE + 180, -lat]),
  ...range(-180, 177, 3).map((lng): Place => [MIDDLE - lng, -90]),
])
const AROUND_RING = Int32Array.from({ length: AROUND.count }, (_, i) => i)

/** Call this before `traceLand` and `traceBorders`. */
export const projectWorld = (camera: Camera): void => WORLD.project(camera)
/** One country, to fill with the even-odd rule: a country can have holes. */
export function traceLand(pen: Pen, land: Land, camera: Camera): void {
  for (const ring of land.rings) traceRing(pen, WORLD, ring, camera)
}
export function traceBorders(pen: Pen, camera: Camera): void {
  for (const [from, to] of INNER) traceLine(pen, WORLD, from, to, camera)
}
/** Thin lines every 30 degrees. */
export function traceGraticule(pen: Pen, camera: Camera): void {
  GRATICULE.project(camera)
  let from = 0
  for (const { length } of LINES) {
    traceLine(pen, GRATICULE, from, from + length, camera)
    from += length
  }
}

/** The whole surface, land and sea, to fill with the even-odd rule. */
export function traceSea(pen: Pen, camera: Camera): void {
  if (!isOpen(camera)) {
    // The gap where the globe opens is only behind it, or it is cut out of the disc.
    const [x, y, z] = turnBack(camera.matrix, [0, 0, -1])
    const inGap = Math.abs(Math.atan2(x, z)) > Math.PI * camera.bend || Math.abs(Math.asin(clamp(y, -1, 1))) > Math.PI / 2 * camera.bend
    if (camera.bend === 1 || !inGap) {
      const radius = camera.scale / camera.bend
      pen.moveTo(camera.x + radius, camera.y)
      for (let i = 1; i < 180; i++) pen.lineTo(camera.x + Math.cos(i * 2 * RADIANS) * radius, camera.y + Math.sin(i * 2 * RADIANS) * radius)
      pen.closePath()
    }
    if (camera.bend === 1) return
  }
  AROUND.project(camera)
  traceRing(pen, AROUND, AROUND_RING, camera)
}

/** One place in pixels. `front` goes from 1 in the middle to 0 at the edge, and is negative behind the globe. */
export function pointAt(camera: Camera, [lng, lat]: Place): { x: number, y: number, front: number } {
  const [a, b] = [shortest(lng - MIDDLE) * RADIANS, clamp(lat, -90, 90) * RADIANS]
  const [x, y, z] = turn(camera.matrix, onSphere(a, b, camera.bend))
  const [mapX, mapY] = flatten(a, b)
  return {
    x: camera.x + camera.scale * (mix(x / camera.bend, mapX, camera.flat) - camera.panX),
    y: camera.y - camera.scale * (mix(y / camera.bend, mapY, camera.flat) - camera.panY),
    front: isOpen(camera) ? 1 : z,
  }
}

/** Where a place is on the flat map, counted from its middle. */
export const onMap = ([lng, lat]: Place): [number, number] => flatten(shortest(lng - MIDDLE) * RADIANS, clamp(lat, -90, 90) * RADIANS)

/** The place at a point in the picture. Null beside the world, or while it is unfolding. */
export function placeAt(camera: Camera, px: number, py: number): Place | null {
  const x = (px - camera.x) / camera.scale + camera.panX
  const y = (camera.y - py) / camera.scale + camera.panY
  if (camera.flat === 1) {
    if (Math.abs(y) > HALF_HEIGHT) return null
    let angle = y / K1
    for (let i = 0; i < 12; i++) {
      const a2 = angle * angle
      const a6 = a2 ** 3
      angle -= (angle * (K1 + K2 * a2 + a6 * (K3 + K4 * a2)) - y) / (K1 + 3 * K2 * a2 + a6 * (7 * K3 + 9 * K4 * a2))
    }
    const lat = Math.asin(clamp(Math.sin(angle) * 2 / Math.sqrt(3), -1, 1))
    const lng = x / flatten(1, lat)[0]
    return Math.abs(lng) > Math.PI ? null : [MIDDLE + lng / RADIANS, lat / RADIANS]
  }
  const z2 = 1 - x * x - y * y
  if (camera.bend < 1 || z2 < 0) return null
  const [a, b, c] = turnBack(camera.matrix, [x, y, Math.sqrt(z2)])
  return [shortest(Math.atan2(a, c) / RADIANS + MIDDLE), Math.asin(clamp(b, -1, 1)) / RADIANS]
}

/** Does a line from this place to the right cross the outline an odd number of times? And how far is the outline, in degrees? */
function look(ring: Place[], x: number, y: number, narrow: number): { inside: boolean, away: number } {
  let [inside, away] = [false, Infinity]
  let [bx, by] = ring.at(-1)!
  for (const [ax, ay] of ring) {
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside
    const [dx, dy, ox, oy] = [(bx - ax) * narrow, by - ay, (x - ax) * narrow, y - ay]
    const part = clamp((ox * dx + oy * dy) / (dx * dx + dy * dy || 1), 0, 1)
    away = Math.min(away, Math.hypot(ox - dx * part, oy - dy * part));
    [bx, by] = [ax, ay]
  }
  return { inside, away }
}

/**
 * The country at a place, as an index in LANDS. Just beside a coast counts too,
 * up to `near` degrees. Next to a tiny country, the tiny one wins.
 */
export function landAt([lng, lat]: Place, near = 0): number | null {
  // A degree of longitude gets shorter towards the poles.
  const narrow = Math.max(0.05, Math.cos(lat * RADIANS))
  const found = LANDS.flatMap(({ places }, land) => {
    let [inside, away, isTiny] = [false, Infinity, true]
    for (const ring of places) {
      const [left, bottom, right, top] = BOXES.get(ring)!
      if (Math.max((right - left) * narrow, top - bottom) > near * 0.6) isTiny = false
      // Some outlines go on after 180 degrees.
      const x = lng + Math.round(((left + right) / 2 - lng) / 360) * 360
      if (x < left - near / narrow || x > right + near / narrow || lat < bottom - near || lat > top + near) continue
      const seen = look(ring, x, lat, narrow)
      // A hole flips it back: Lesotho is not South Africa.
      if (seen.inside) inside = !inside
      away = Math.min(away, seen.away)
    }
    return inside || away <= near ? [{ land, inside, away, isTiny }] : []
  })
  const hit = found.find(({ inside }) => inside)
  if (hit?.isTiny) return hit.land
  const closest = found.filter(({ isTiny, away }) => !hit || (isTiny && away < near / 5)).sort((a, b) => a.away - b.away)[0]
  return (closest ?? hit)?.land ?? null
}
const BOXES = new Map(LANDS.flatMap(land => land.places).map((ring) => {
  const [lngs, lats] = [ring.map(place => place[0]), ring.map(place => place[1])]
  return [ring, [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)] as const]
}))

/** Writes the `d` of an SVG path, as steps from point to point: that is the shortest text. Leaves out steps that nobody sees. */
export function pathPen(): Pen & { d: () => string } {
  let [text, x, y] = ['', 0, 0]
  let [startX, startY] = [0, 0]
  // Written with the first step, because an outline can be smaller than a pixel.
  let begun = false
  const short = (value: number) => Math.round(value * 10) / 10
  return {
    moveTo(px, py) {
      [startX, startY] = [short(px), short(py)]
      begun = false
    },
    lineTo(px, py) {
      const [fromX, fromY] = begun ? [x, y] : [startX, startY]
      const [toX, toY] = [short(px), short(py)]
      if (Math.hypot(toX - fromX, toY - fromY) < 1.2) return
      text = begun ? `${text} ` : `${text}m${short(startX - x)},${short(startY - y)}l`
      text += `${short(toX - fromX)},${short(toY - fromY)}`
      begun = true;
      [x, y] = [toX, toY]
    },
    closePath() {
      if (!begun) return
      text += 'z';
      // The next step counts from where this outline began.
      [x, y] = [startX, startY]
      begun = false
    },
    d: () => text,
  }
}
