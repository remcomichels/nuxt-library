// The way of a line from the end of one task to the start of another. It only
// goes sideways between two rows, where nothing is, and picks a place in every
// row it passes where it doesn't run through a bar or a text.

interface Point { x: number, y: number }
/** Something in a row that a line rather goes around. A higher cost is a longer way around. */
export interface Block { from: number, to: number, cost: number }
/** A piece of a line that is already there. */
export interface Drawn { from: number, to: number, between: number, left: number, right: number, y: number }
interface Options {
  /** What stands in every row. */
  blocks: Block[][]
  rowHeight: number
  /** Where the first row begins. */
  top: number
  /** How far a line goes straight on before it bends. */
  gap: number
  /** The right edge of the plan. */
  right: number
  /** The lines so far. This line adds itself. */
  drawn?: Drawn[]
  /** How far lines stay apart when they run between the same two rows. */
  lane?: number
}

const BEND = 30 // two bends more are worth this many pixels
const LEAST = 8 // a line goes at least this far straight on, when that saves bends

export function routeOf(from: { x: number, row: number }, to: { x: number, row: number }, { blocks, rowHeight, top, gap, right, drawn = [], lane = 5 }: Options): Point[] {
  const down = to.row > from.row ? 1 : -1
  const rows = Array.from({ length: Math.abs(to.row - from.row) + 1 }, (_, i) => from.row + i * down)
  // With little room between the two tasks, one place between them is enough.
  const room = to.x - from.x
  const [first, last] = room >= 2 * LEAST && room < 2 * gap ? [from.x + Math.min(gap, room - LEAST), from.x + Math.min(gap, room - LEAST)] : [from.x + gap, to.x - gap]
  const others = drawn.filter(line => line.from !== from.row && line.to !== to.row)
  const passing = (row: number): Block[] => others.filter(line => line.left === line.right && line.between === row).map(({ left }) => ({ from: left - 5, to: left + 5, cost: 45 }))
  const inRow = new Map(rows.map(row => [row, [...(blocks[row] ?? []), ...passing(row)]]))
  // Every place that can be the best one: the two ends, and just beside each block.
  const places = [...new Set([first, last, ...[...inRow.values()].flatMap(own => own.flatMap(block => [block.from - 1, block.to + 1]))])]
    .filter(x => x === first || x === last || (x > 2 && x < right - 2))
    .sort((a, b) => a - b)

  /** What it costs to be at `x` in this row. */
  const costAt = (x: number, row: number, step: number): number => {
    const own = inRow.get(row)!
    // In the first and last row the line also runs sideways, between its task and `x`.
    if (step === 0) return x < from.x + LEAST ? Infinity : Math.max(0, first - x) + Math.max(0, x - first) * 0.001 + sum(own, block => block.to > from.x && block.from < x)
    if (step === rows.length - 1) return x > to.x - LEAST ? Infinity : Math.max(0, x - last) + sum(own, block => block.from < to.x && block.to > x)
    return sum(own, block => block.from < x && block.to > x)
  }

  // The cheapest way to every place, row by row.
  let costs = places.map(x => costAt(x, rows[0]!, 0) + Math.abs(x - first))
  const cameFrom: number[][] = []
  for (let step = 1; step < rows.length; step++) {
    const best = costs.map((cost, i) => ({ cost, i }))
    const pass = (i: number, before: number) => {
      const cost = best[before]!.cost + Math.abs(places[i]! - places[before]!)
      if (cost < best[i]!.cost) best[i] = { cost, i: best[before]!.i }
    }
    for (let i = 1; i < places.length; i++) pass(i, i - 1)
    for (let i = places.length - 2; i >= 0; i--) pass(i, i + 1)
    const before = costs
    const chosen = best.map(({ cost, i }, at) => cost + BEND < before[at]! ? { cost: cost + BEND, i } : { cost: before[at]!, i: at })
    cameFrom.push(chosen.map(({ i }) => i))
    costs = chosen.map(({ cost }, at) => cost + costAt(places[at]!, rows[step]!, step))
  }
  let place = 0
  costs.forEach((cost, i) => { if (cost + Math.abs(places[i]! - last) < costs[place]! + Math.abs(places[place]! - last)) place = i })
  const way = [place]
  for (let step = rows.length - 2; step >= 0; step--) way.unshift(place = cameFrom[step]![place]!)

  const middle = (row: number) => top + (row + 0.5) * rowHeight
  const points: Point[] = [{ x: from.x, y: middle(from.row) }, { x: places[way[0]!]!, y: middle(from.row) }]
  for (let step = 1; step < rows.length; step++) {
    if (way[step] === way[step - 1]) continue
    const between = Math.max(rows[step]!, rows[step - 1]!)
    const [a, b] = [places[way[step - 1]!]!, places[way[step]!]!]
    const [left, right] = [Math.min(a, b), Math.max(a, b)]
    const beside = others.filter(line => line.left < line.right && line.between === between - 0.5 && line.left < right + 4 && line.right > left - 4)
    const y = [0, lane, -lane].map(shift => top + between * rowHeight + shift).find(at => beside.every(line => Math.abs(line.y - at) > 1)) ?? top + between * rowHeight
    points.push({ x: a, y }, { x: b, y })
    drawn.push({ from: from.row, to: to.row, between: between - 0.5, left, right, y })
  }
  rows.forEach((row, step) => { const x = places[way[step]!]!; drawn.push({ from: from.row, to: to.row, between: row, left: x, right: x, y: 0 }) })
  points.push({ x: places[way.at(-1)!]!, y: middle(to.row) }, { x: to.x, y: middle(to.row) })
  return points
}

const sum = (blocks: Block[], hit: (block: Block) => boolean): number => blocks.reduce((total, block) => total + (hit(block) ? block.cost : 0), 0)
const round = (value: number) => Math.round(value * 100) / 100

/** The `d` of a line through points that are straight below or beside each other, with round corners. */
export function roundPath(points: Point[], radius: number): string {
  let path = `M${round(points[0]!.x)},${round(points[0]!.y)}`
  const go = (from: Point, to: Point) => from.y === to.y ? `H${round(to.x)}` : `V${round(to.y)}`
  for (let i = 1; i < points.length; i++) {
    const [before, corner, after] = [points[i - 1]!, points[i]!, points[i + 1]]
    if (!after) return path + go(before, corner)
    const lengths = [before, after].map(point => Math.abs(point.x - corner.x) + Math.abs(point.y - corner.y))
    const r = Math.min(radius, lengths[0]! / 2, lengths[1]! / 2)
    const towards = (point: Point, length: number): Point => length === 0 ? corner : { x: corner.x + (point.x - corner.x) / length * r, y: corner.y + (point.y - corner.y) / length * r }
    const [a, b] = [towards(before, lengths[0]!), towards(after, lengths[1]!)]
    path += `${go(before, a)}Q${round(corner.x)},${round(corner.y)} ${round(b.x)},${round(b.y)}`
  }
  return path
}
