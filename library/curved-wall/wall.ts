// Where every card of the wall goes. Only maths, so it can be tested without a browser.
import type { Card, Scene, View } from '../_shared/cardRenderer'

export interface WallSettings {
  /** How many different pictures there are. */
  count: number
  cardSize: number
  ratio: number
  gap: number
  direction: 'sideways' | 'up'
  alternate: boolean
  shape: 'sphere' | 'barrel'
  curve: number
  shift: number
  tilt: number
  closeness: number
}

/** The wall as it fits this frame. */
export interface Fit {
  /** 1 / radius. Negative: around you. 0 is flat. */
  curvature: number
  /** In degrees. */
  tilt: number
  /** The part of the wall that is in the frame, in px along the wall. y goes up. */
  left: number
  right: number
  bottom: number
  top: number
  /** How far the wall goes back in the frame, in px. */
  far: number
}

/** The steepest place that may be in the frame, in radians. Closer to the poles of a sphere, columns get too narrow. */
const MAX_LATITUDE = { sideways: 0.9, up: 0.72 }
const MAX_LONGITUDE = 1.15
/** The most that perspective may enlarge the wall. */
const MAX_SCALE = 2.6
/** Cosine of the angle between the wall and the line of sight. Lower shows cards too much from the side. */
const MIN_FACING = 0.3
/** The largest part of a circle that one card may cover, in radians. On a sphere, larger cards would overlap at their corners. */
const MAX_CARD = { sphere: 0.5, barrel: 0.8 }

const mod = (value: number, by: number) => ((value % by) + by) % by
const odd = (value: number) => mod(value, 2) === 1

export const eyeOf = (view: View, closeness: number) => view.side * 60 / Math.max(1, closeness)

/** Looks from the eye through points on the border of the frame. Nothing when the wall doesn't fill it well. */
function look(view: View, settings: WallSettings, curvature: number, tilt: number): Fit | undefined {
  const eye = eyeOf(view, settings.closeness)
  const [cos, sin] = [Math.cos(tilt * Math.PI / 180), Math.sin(tilt * Math.PI / 180)]
  const sphere = settings.shape === 'sphere'
  const fit: Fit = { curvature, tilt, left: 0, right: 0, bottom: 0, top: 0, far: 1 }
  // The eye, turned back by the tilt. The wall itself then stands straight.
  const [eyeY, eyeZ] = [sin * eye, cos * eye]
  for (let index = 0; index < 48; index++) {
    const along = (index % 12) / 6 - 1
    const [u, v] = [[along, 1], [1, -along], [-along, -1], [-1, along]][Math.floor(index / 12)]!
    const [x, high] = [u! * view.width / 2, v! * view.height / 2]
    const [y, z] = [cos * high - sin * eye, -sin * high - cos * eye]
    const length = Math.hypot(x, y, z)
    let [reach, longitude, latitude] = [0, 0, 0]
    let facing = -z / length
    if (curvature === 0) {
      if (z >= 0) return
      reach = -eyeZ / z
    } else {
      const middle = -1 / curvature
      const round = sphere ? x : 0
      const a = round * round + y * y + z * z
      const b = eyeY * y + (eyeZ - middle) * z
      const c = eyeY * eyeY + (eyeZ - middle) ** 2 - middle * middle
      const root = b * b - a * c
      if (root < 0) return
      // Around you: the far side. Bulging: the near side.
      reach = (-b + (curvature < 0 ? 1 : -1) * Math.sqrt(root)) / a
      if (reach <= 0) return
      const [hitX, hitY, hitZ] = [reach * round, eyeY + reach * y, eyeZ + reach * z]
      const depth = (hitZ - middle) * Math.sign(-middle)
      longitude = sphere ? Math.atan2(hitX, depth) : 0
      latitude = Math.atan2(hitY, Math.hypot(sphere ? hitX : 0, depth))
      if (Math.abs(latitude) > (sphere ? MAX_LATITUDE[settings.direction] : MAX_LATITUDE.sideways) || Math.abs(longitude) > MAX_LONGITUDE || (!sphere && depth < 0)) return
      facing = Math.sqrt(root) / Math.abs(middle) / length
    }
    // `reach` is 1 at the depth of the middle.
    if (facing < MIN_FACING || reach < 1 / MAX_SCALE) return
    const across = curvature !== 0 && sphere ? longitude / Math.abs(curvature) : reach * x
    const up = curvature !== 0 ? latitude / Math.abs(curvature) : eyeY + reach * y
    fit.left = Math.min(fit.left, across)
    fit.right = Math.max(fit.right, across)
    fit.bottom = Math.min(fit.bottom, up)
    fit.top = Math.max(fit.top, up)
    fit.far = Math.max(fit.far, (reach - 1) * eye)
  }
  return fit
}

/** The largest part of `most` for which `works` still gives something. */
function largest<T>(most: number, works: (value: number) => T | undefined): T | undefined {
  let found = works(most)
  if (found) return found
  let [low, high] = [0, most]
  for (let turn = 0; turn < 16; turn++) {
    const half = (low + high) / 2
    const next = works(half)
    if (next) [found, low] = [next, half]
    else high = half
  }
  return found
}

/**
 * How far the wall can curve and lean depends on the frame: too far leaves empty corners.
 * So 100 is the most that this frame can have, and other values are a part of that.
 */
export function fitWall(view: View, settings: WallSettings): Fit {
  const flat = largest(settings.tilt, tilt => look(view, settings, 0, tilt)) ?? look(view, settings, 0, 0)!
  const part = Math.max(-1, Math.min(1, settings.curve / 100))
  if (part === 0) return flat
  const { width, height } = sizesOf(view, settings)
  const steepest = MAX_CARD[settings.shape] / (settings.shape === 'sphere' ? Math.max(width, height) : height)
  const most = largest(Math.sign(part) * Math.min(4 / view.side, steepest), curvature => look(view, settings, curvature, flat.tilt))
  return (most && look(view, settings, most.curvature * Math.abs(part), flat.tilt)) ?? most ?? flat
}

const common = (a: number, b: number): number => b === 0 ? a : common(b, a % b)

/** How many pictures the next line skips, at least `least` away from the same picture. Prefers a number that brings all pictures round. */
function skip(count: number, least: number): number {
  let best = 0
  let lowest = Infinity
  for (let step = least; step <= count - least; step++) {
    const penalty = Math.abs(step - count * 0.38) + (common(count, step) > 1 ? count : 0)
    if (penalty < lowest) [best, lowest] = [step, penalty]
  }
  return best
}

/** The picture at a place. A line is a row when the wall moves sideways, and a column when it moves up. */
export function pictureAt(line: number, place: number, { count, alternate }: Pick<WallSettings, 'count' | 'alternate'>): number {
  if (count < 2) return 0
  // Lines that pass each other share no pictures, or equal ones would meet.
  if (alternate && count > 3) {
    const first = odd(line) ? 1 : 0
    const own = Math.ceil((count - first) / 2)
    return first + 2 * mod(place + Math.floor(line / 2) * skip(own, 1), own)
  }
  if (count < 4) return mod(place + (odd(line) ? count - 1 : 0), count)
  return mod(place + line * skip(count, 2), count)
}

export function sizesOf(view: View, settings: WallSettings) {
  const width = view.side * settings.cardSize / 100
  const height = width / settings.ratio
  const gap = Math.min(width, height) * settings.gap / 100
  return { width, height, stepX: width + gap, stepY: height + gap }
}

/** Where a card is on the flat wall, in px from the middle. y goes up. */
export function placeOf(column: number, row: number, view: View, settings: WallSettings) {
  const { stepX, stepY } = sizesOf(view, settings)
  const up = settings.direction === 'up'
  const other = odd(up ? column : row)
  // On an endless wall, a whole card further is the same as nothing.
  const moved = (other ? settings.shift % 1 : 0) - (other && settings.alternate ? -1 : 1) * view.flow
  return {
    x: (column - view.x + (up ? 0 : moved)) * stepX,
    // Dragging counts in the width of a card, both ways.
    y: view.y * stepX - (row + (up ? moved : 0)) * stepY,
  }
}

export function arrangeWall(view: View, settings: WallSettings, fit: Fit): Scene {
  const { width, height, stepX, stepY } = sizesOf(view, settings)
  const { curvature } = fit
  const radius = curvature === 0 ? Infinity : 1 / Math.abs(curvature)
  const sphere = settings.shape === 'sphere' && curvature !== 0
  const up = settings.direction === 'up'
  const eye = eyeOf(view, settings.closeness)
  const [cos, sin] = [Math.cos(fit.tilt * Math.PI / 180), Math.sin(fit.tilt * Math.PI / 180)]
  const cards: Card[] = []

  /**
   * Around a sphere, a row higher up is a smaller circle. Rows measure at the side of the card where it is smallest.
   * Columns a little nearer to the middle, or the space between them becomes too wide at the other side.
   */
  const inward = height / (up ? 4 : 2)
  const narrow = (y: number) => sphere ? Math.max(0.2, Math.cos(Math.min(1.4, (Math.abs(y) + inward) / radius))) : 1

  function add(column: number, row: number, x: number, y: number): void {
    // When rows move sideways each has its own circle, with room for fewer cards. Columns stay in line, so there the cards get narrower.
    const small = up ? narrow(y) : 1
    const longitude = sphere ? x / radius / (up ? 1 : narrow(y)) : 0
    const latitude = curvature === 0 ? 0 : y / radius
    const card: Card = { key: `${column}:${row}`, image: pictureAt(up ? column : row, up ? row : column, settings), x, y, z: 0, width: width * small, height }
    if (curvature !== 0) {
      const side = Math.sign(curvature)
      if (sphere) card.x = radius * Math.cos(latitude) * Math.sin(longitude)
      card.y = radius * Math.sin(latitude)
      card.z = side * radius * (Math.cos(latitude) * Math.cos(longitude) - 1)
      card.yaw = side * longitude
      card.pitch = -side * latitude
      card.bendX = sphere ? curvature : 0
      card.bendY = curvature
    }
    // Is it in the frame? A circle around the card is close enough.
    const around = Math.hypot(width, height) / 2 * 1.1
    const depth = sin * card.y + cos * card.z
    const scale = eye / Math.max(eye * 0.1, eye - depth - around * 0.5)
    if (Math.abs(card.x) * eye / Math.max(1, eye - depth) > view.width / 2 + around * scale) return
    if (Math.abs(cos * card.y - sin * card.z) * eye / Math.max(1, eye - depth) > view.height / 2 + around * scale) return
    cards.push(card)
  }

  const zero = placeOf(0, 0, view, settings)
  if (up) {
    for (let column = Math.floor((fit.left - zero.x) / stepX - 0.2); column <= Math.ceil((fit.right - zero.x) / stepX + 0.2); column++) {
      const start = placeOf(column, 0, view, settings)
      for (let row = Math.floor((start.y - fit.top) / stepY - 0.2); row <= Math.ceil((start.y - fit.bottom) / stepY + 0.2); row++) {
        add(column, row, start.x, start.y - row * stepY)
      }
    }
  } else {
    for (let row = Math.floor((zero.y - fit.top) / stepY - 0.2); row <= Math.ceil((zero.y - fit.bottom) / stepY + 0.2); row++) {
      const start = placeOf(0, row, view, settings)
      const part = narrow(start.y)
      for (let column = Math.floor((fit.left * part - start.x) / stepX - 0.2); column <= Math.ceil((fit.right * part - start.x) / stepX + 0.2); column++) {
        add(column, row, start.x + column * stepX, start.y)
      }
    }
  }
  return { cards, tilt: fit.tilt, far: fit.far, longest: Math.max(width, height) }
}

/** The nearest card with this picture that is at least half a card to the side, or already in the middle. In px from the middle. */
export function nearestCard(image: number, view: View, settings: WallSettings): { x: number, y: number } {
  const { stepX, stepY } = sizesOf(view, settings)
  const zero = placeOf(0, 0, view, settings)
  const [column, row] = [Math.round(-zero.x / stepX), Math.round(zero.y / stepY)]
  const up = settings.direction === 'up'
  const reach = settings.count + 1
  let best = { x: 0, y: 0 }
  let least = Infinity
  for (let c = column - reach; c <= column + reach; c++) {
    // Columns or rows that move the other way are somewhere else by now.
    const first = up ? Math.round(placeOf(c, 0, view, settings).y / stepY) : row
    for (let r = first - reach; r <= first + reach; r++) {
      const from = up ? c : c + Math.round((zero.x - placeOf(0, r, view, settings).x) / stepX)
      if (pictureAt(up ? c : r, up ? r : from, settings) !== image) continue
      const place = placeOf(from, r, view, settings)
      const distance = Math.hypot(place.x, place.y)
      if (distance >= least || (distance > 1 && Math.abs(place.x) < stepX * 0.45)) continue
      ;[best, least] = [place, distance]
    }
  }
  return best
}
