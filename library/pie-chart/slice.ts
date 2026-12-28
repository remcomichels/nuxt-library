import { arcPath, onCircle } from '../_shared/chart'

const round = (value: number) => Math.round(value * 100) / 100

/**
 * The `d` of one slice around 0,0. `gap` is the space in pixels to the next
 * slice: the sides stay parallel to each other, so it is as wide at the centre as
 * at the edge. `corner` rounds the corners, as far as the slice has room for it.
 * Angles are in turns.
 */
export function slicePath(inner: number, outer: number, from: number, to: number, gap: number, corner: number): string {
  const turn = Math.min(1, to - from)
  const half = gap / 2
  if (!(turn > 0) || !(outer > half)) return ''
  if (turn > 0.9999) return arcPath(0, 0, inner, outer, 0, 1)

  // A slice under half a turn has room for a circle of this size at a given radius.
  const narrow = turn < 0.5
  const sine = Math.sin(turn * Math.PI)
  if (narrow && half / outer >= sine) return ''
  const pointed = inner <= half || (narrow && half / inner >= sine)
  const most = Math.max(0, Math.min(corner, (outer - (pointed ? 0 : inner)) / 2))
  const far = narrow ? Math.min(most, (sine * outer - half) / (1 + sine)) : most
  const near = pointed ? 0 : narrow && sine < 0.9999 ? Math.min(most, (sine * inner - half) / (1 - sine)) : most

  // A point next to one of the two sides: `along` it and `aside` from it.
  const beside = (side: 1 | -1, along: number, aside: number) => {
    const angle = Math.atan2(aside, along) / (Math.PI * 2)
    return onCircle(0, 0, Math.hypot(along, aside), side === 1 ? from + angle : to - angle)
  }
  // Where a rounded corner touches the circle and the side.
  const cornerAt = (side: 1 | -1, radius: number, middle: number, size: number) => {
    const aside = half + size
    const along = Math.sqrt(Math.max(0, middle ** 2 - aside ** 2))
    return { arc: beside(side, along * radius / middle, aside * radius / middle), side: beside(side, along, half), turn: Math.atan2(aside, along) / (Math.PI * 2) }
  }
  const at = ({ x, y }: { x: number, y: number }) => `${round(x)},${round(y)}`
  const bend = (size: number, sweep: 0 | 1, large: 0 | 1, point: { x: number, y: number }) => `A${round(size)},${round(size)} 0 ${large} ${sweep} ${at(point)}`

  const a = cornerAt(1, outer, outer - far, far)
  const b = cornerAt(-1, outer, outer - far, far)
  const outside = `M${at(a.side)}${bend(far, 1, 0, a.arc)}${bend(outer, 1, turn - 2 * a.turn > 0.5 ? 1 : 0, b.arc)}${bend(far, 1, 0, b.side)}`
  // Without a hole, both sides meet in one point close to the centre.
  if (pointed) return `${outside}L${at(onCircle(0, 0, half / Math.max(sine, 0.0001), (from + to) / 2))}Z`

  const c = cornerAt(-1, inner, inner + near, near)
  const d = cornerAt(1, inner, inner + near, near)
  return `${outside}L${at(c.side)}${bend(near, 1, 0, c.arc)}${bend(inner, 0, turn - 2 * c.turn > 0.5 ? 1 : 0, d.arc)}${bend(near, 1, 0, d.side)}Z`
}

/** Adds up the sizes to places around the circle, in turns. Slices that count stay wide enough to see. */
export function placeSlices(sizes: number[], counts: boolean[], smallest: number): Array<{ from: number, to: number }> {
  const total = sizes.reduce((sum, size) => sum + size, 0)
  if (!(total > 0)) return sizes.map(() => ({ from: 0, to: 0 }))
  const least = Math.min(smallest, 0.5 / sizes.length)
  const turns = sizes.map((size, i) => counts[i] && size > 0 ? Math.max(least, size / total) : size / total)
  // What the small ones got extra comes off the others, in proportion.
  const extra = turns.reduce((sum, turn) => sum + turn, 0) - 1
  const spare = turns.reduce((sum, turn) => sum + Math.max(0, turn - least), 0)
  let at = 0
  return turns.map((turn) => {
    const from = at
    at += extra > 1e-9 && turn > least ? turn - extra * (turn - least) / spare : turn
    return { from, to: at }
  })
}
