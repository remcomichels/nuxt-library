// Cells with straight sides that fill a polygon, each as large as its number.
//
// Every cell has a site: a point with a weight. A place belongs to the site for
// which (distance² − weight) is smallest, which always gives straight sides. The
// sites move to the middle of their cells a fixed number of times, and the
// weights are solved (Newton's method) until all areas are right.
import { boxOf, contains, measure } from './polygon'
import type { Point } from './polygon'

export interface Site { x: number, y: number, weight: number }
interface Corner extends Point {
  /** Whose cell is on the other side of the line to the next corner. -1 is the edge. */
  beside: number
}

function cellOf(i: number, sites: Site[], start: Corner[]): Corner[] {
  const site = sites[i]!
  let cell = start
  for (let j = 0; j < sites.length && cell.length > 0; j++) {
    if (j === i) continue
    const other = sites[j]!
    const [a, b] = [2 * (other.x - site.x), 2 * (other.y - site.y)]
    const c = (other.x - site.x) * (other.x + site.x) + (other.y - site.y) * (other.y + site.y) - other.weight + site.weight
    let isCut = false
    for (const { x, y } of cell) if (a * x + b * y > c) { isCut = true; break }
    if (!isCut) continue
    const kept: Corner[] = []
    for (let k = 0; k < cell.length; k++) {
      const [p, q] = [cell[k]!, cell[(k + 1) % cell.length]!]
      const [now, then] = [a * p.x + b * p.y - c, a * q.x + b * q.y - c]
      if (now <= 0) kept.push(p)
      if ((now <= 0) === (then <= 0)) continue
      const t = now / (now - then)
      kept.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, beside: now <= 0 ? j : p.beside })
    }
    cell = kept.length > 2 ? kept : []
  }
  return cell
}

/** The cells of these sites inside `polygon`. A cell can be empty. */
export function drawCells(sites: Site[], polygon: Point[]): Corner[][] {
  const start = polygon.map(({ x, y }) => ({ x, y, beside: -1 }))
  return sites.map((_, i) => cellOf(i, sites, start))
}

const areasOf = (cells: Corner[][]) => cells.map(cell => measure(cell).area)
const lengthOf = (list: number[]) => Math.sqrt(list.reduce((sum, value) => sum + value * value, 0))

/** Changes the weights until every area is right, or `rounds` are over. Returns the cells. */
function balance(sites: Site[], polygon: Point[], goals: number[], rounds: number, precision: number): Corner[][] {
  let cells = drawCells(sites, polygon)
  let areas = areasOf(cells)
  const least = Math.min(...areas, ...goals) / 2
  for (let round = 0; round < rounds; round++) {
    const missing = goals.map((goal, i) => goal - areas[i]!)
    if (missing.every((miss, i) => Math.abs(miss) <= precision * goals[i]!)) break
    const change = solve(sites, cells, missing)
    let done = false
    // Smaller steps until it helps and no cell gets lost.
    for (let step = 1; step > 0.001 && !done; step /= 2) {
      const next = sites.map((site, i) => ({ ...site, weight: site.weight + change[i]! * step }))
      const nextCells = drawCells(next, polygon)
      const nextAreas = areasOf(nextCells)
      if (Math.min(...nextAreas) < least || lengthOf(goals.map((goal, i) => goal - nextAreas[i]!)) > (1 - step / 2) * lengthOf(missing)) continue
      sites.forEach((site, i) => { site.weight = next[i]!.weight })
      ;[cells, areas, done] = [nextCells, nextAreas, true]
    }
    if (!done) break
  }
  return cells
}

/**
 * Which change in the weights gives these changes in area? More weight moves a
 * line by 1 / (2 × the distance between its sites), over its whole length.
 * Solved with conjugate gradients, because every cell only knows its neighbours.
 */
function solve(sites: Site[], cells: Corner[][], goal: number[]): number[] {
  const links = cells.map((cell, i) => cell.flatMap((p, k) => {
    if (p.beside < 0) return []
    const q = cell[(k + 1) % cell.length]!
    const other = sites[p.beside]!
    const [x, y, dx, dy] = [q.x - p.x, q.y - p.y, other.x - sites[i]!.x, other.y - sites[i]!.y]
    return [{ to: p.beside, pull: Math.sqrt((x * x + y * y) / Math.max(1e-12, dx * dx + dy * dy)) / 2 }]
  }))
  const own = links.map(list => list.reduce((sum, { pull }) => sum + pull, 0) || 1)
  const apply = (v: number[]) => links.map((list, i) => list.reduce((sum, { to, pull }) => sum - pull * v[to]!, own[i]! * v[i]!))
  const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i]!, 0)
  const result = goal.map(() => 0)
  let rest = [...goal]
  let eased = rest.map((value, i) => value / own[i]!)
  let direction = [...eased]
  let strength = dot(rest, eased)
  const enough = strength * 1e-12
  for (let i = 0; i < goal.length * 2 && strength > enough; i++) {
    const moved = apply(direction)
    const along = dot(direction, moved)
    if (!(along > 0)) break
    const step = strength / along
    for (let k = 0; k < result.length; k++) result[k]! += step * direction[k]!
    rest = rest.map((value, k) => value - step * moved[k]!)
    eased = rest.map((value, k) => value / own[k]!)
    const next = dot(rest, eased)
    direction = eased.map((value, k) => value + next / strength * direction[k]!)
    strength = next
  }
  return result
}

/** Always the same numbers between 0 and 1. */
function dice(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6D2B79F5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** One cell per size, in the same order. Sizes must be positive. */
export function cells(sizes: number[], polygon: Point[], seed = 7): { sites: Site[], cells: Point[][] } {
  const { area, centre } = measure(polygon)
  if (sizes.length < 2 || !(area > 0)) return { sites: sizes.map(() => ({ ...centre, weight: 0 })), cells: sizes.map(() => polygon) }
  const box = boxOf(polygon)
  const roll = dice(seed)
  const sites: Site[] = sizes.map(() => {
    let point = centre
    for (let i = 0; i < 40; i++) {
      point = { x: box.x + roll() * box.width, y: box.y + roll() * box.height }
      if (contains(polygon, point)) break
      point = { x: centre.x + (roll() - 0.5) * 0.01 * box.width, y: centre.y + (roll() - 0.5) * 0.01 * box.height }
    }
    return { ...point, weight: 0 }
  })
  // The smallest cells still get 1/50,000 of the area, or the maths loses them.
  const total = sizes.reduce((sum, size) => sum + size, 0)
  const parts = sizes.map(size => Math.max(2e-5, size / total))
  const all = parts.reduce((sum, part) => sum + part, 0)
  const goals = parts.map(part => part / all * area)

  const steps = sizes.length > 100 ? 6 : sizes.length > 40 ? 12 : 24
  for (let i = 0; i <= steps; i++) {
    const isLast = i === steps
    const drawn = balance(sites, polygon, goals, isLast ? 60 : 6, isLast ? 0.002 : 0.1)
    if (isLast) return { sites, cells: drawn.map(cell => cell.map(({ x, y }) => ({ x, y }))) }
    // Without weights no cell is ever empty, so every round starts there.
    drawn.forEach((cell, k) => { sites[k] = { ...measure(cell).centre, weight: 0 } })
  }
  return { sites, cells: [] }
}

/** The weight at which a new site at this place has almost no cell yet. */
export function weightOfNothing(site: Point, others: Site[]): number {
  let [closest, weight] = [Infinity, 0]
  for (const other of others) {
    const far = (site.x - other.x) ** 2 + (site.y - other.y) ** 2
    if (far - other.weight < closest) [closest, weight] = [far - other.weight, other.weight - far * 1.1]
  }
  return weight
}
