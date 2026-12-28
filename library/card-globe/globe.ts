// Divides the cards over the globe. Everything is in radians on a globe with radius 1,
// so it stays the same when the gallery gets larger or smaller.

export interface GlobeOptions {
  /** Width of a card and the space between two cards, as a part of the radius. */
  width: number
  /** Width divided by height of a card. */
  ratio: number
  /** Part of the width of a card. */
  gap: number
  /** Number of different pictures. */
  pictures: number
}

export interface GlobeCard {
  /** 0 is the equator, positive is above it. */
  row: number
  index: number
  latitude: number
  /** 0 is the front. */
  longitude: number
  image: number
  /** Cards near a pole can be a little smaller. */
  scale: number
}

export interface Globe {
  /** The equator comes first. */
  cards: GlobeCard[]
  width: number
  height: number
  /** From one card on the equator to the next. */
  step: number
}

export const MOST_CARDS = 400
/** Wider cards than this can't follow the globe. */
const WIDEST = 1
/** The golden ratio: with this shift, no two rows near each other start at the same place. */
const SHIFT = 0.618
/** Half the diagonal of the card on the pole. Its corners are round, so a little less. */
const POLE = 0.4

type Place = Omit<GlobeCard, 'image'>

/** How many cards fit next to each other at this latitude. */
function fits(latitude: number, width: number, height: number, gap: number): number {
  // Near a pole the corners of two cards meet first. They are round, so not quite the corner.
  const up = height * 0.42
  const across = Math.cos(latitude) * (Math.cos(width / 2) + Math.cos(up) - 1) - Math.sin(latitude) * Math.sin(up)
  if (across <= 0) return 0
  const half = Math.atan2(Math.sin(width / 2), across)
  // The space may shrink to half. What is left over is shared by all spaces in the row.
  return Math.floor(2 * Math.PI / (2 * half + gap / 2 / Math.cos(latitude)))
}

/** Short rows near a pole get slightly smaller cards when one more fits that way. */
function fill(latitude: number, width: number, height: number, gap: number): { count: number, scale: number } {
  let best = { count: fits(latitude, width, height, gap), scale: 1 }
  if (best.count > 10) return best
  for (const scale of [0.95, 0.9, 0.85]) {
    const count = fits(latitude, width * scale, height * scale, gap)
    if (count * scale > best.count * best.scale) best = { count, scale }
  }
  return best
}

/** Height of the equator, `rows` rows above it and the card on the pole, for a card with height 1. */
const quarter = (rows: number, ratio: number, gap: number) => (rows + 0.5) * (1 + gap * ratio) + POLE * Math.hypot(ratio, 1)

function rowsOf(rows: number, width: number, height: number, gap: number): Place[] {
  const places: Place[] = []
  const add = (row: number, latitude: number, count: number, scale: number) => {
    const start = row * SHIFT - Math.floor(row * SHIFT)
    for (let index = 0; index < count; index++) places.push({ row, index, latitude, longitude: (index + start) / count * 2 * Math.PI, scale })
  }
  add(0, 0, Math.max(1, fits(0, width, height, gap)), 1)
  for (let row = 1; row <= rows; row++) {
    const latitude = row * (height + gap)
    const { count, scale } = fill(latitude, width, height, gap)
    add(row, latitude, count, scale)
    add(-row, -latitude, count, scale)
  }
  // One card on each pole.
  add(rows + 1, Math.PI / 2, 1, 0.9)
  add(-rows - 1, -Math.PI / 2, 1, 0.9)
  return places
}

/** Gives every place a picture, so that all pictures are used and the same ones are far apart. */
function pictured(places: Place[], pictures: number): GlobeCard[] {
  const equator = places.filter(place => place.row === 0).length
  const points = places.map(({ latitude, longitude }) => [Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude), Math.cos(latitude) * Math.cos(longitude)] as const)
  const chosen: number[] = []
  places.forEach((place, index) => {
    if (index < equator || index < pictures) {
      // In their own order on the equator. Not the same one twice where the row closes.
      const twice = index > 0 && index === equator - 1 && index % pictures === 0
      chosen.push(twice ? Math.floor(pictures / 2) : index % pictures)
      return
    }
    const nearest = Array.from({ length: pictures }, () => Infinity)
    const [x, y, z] = points[index]!
    chosen.forEach((image, other) => {
      const [ox, oy, oz] = points[other]!
      nearest[image] = Math.min(nearest[image]!, (x - ox) ** 2 + (y - oy) ** 2 + (z - oz) ** 2)
    })
    chosen.push(nearest.indexOf(Math.max(...nearest)))
  })
  return places.map((place, index) => ({ ...place, image: chosen[index]! }))
}

export function createGlobe({ width, ratio, gap, pictures }: GlobeOptions): Globe {
  const build = (rows: number) => {
    // The size changes a little, so that whole rows fit between the poles.
    const height = Math.PI / 2 / quarter(rows, ratio, gap)
    return { height, width: height * ratio, places: rowsOf(rows, height * ratio, height, height * ratio * gap) }
  }
  let rows = 0
  let globe = build(rows)
  // More rows until the cards are small enough and all pictures fit. Too many cards make it slow.
  for (;;) {
    const next = build(rows + 1)
    const nearer = Math.abs(next.width - width) < Math.abs(globe.width - width)
    if (!nearer && globe.width <= WIDEST && globe.places.length >= pictures) break
    if (next.places.length > MOST_CARDS) break
    rows++
    globe = next
  }
  return {
    cards: pictured(globe.places, Math.max(1, pictures)),
    width: globe.width,
    height: globe.height,
    step: 2 * Math.PI / globe.places.filter(place => place.row === 0).length,
  }
}
