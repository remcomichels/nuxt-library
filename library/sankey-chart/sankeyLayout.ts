// Where everything in a Sankey goes. No Vue and no browser.
//
// A link that skips columns gets a free lane in every column it passes, so its
// band never runs behind a node. A lane ("place" without an id) is laid out as
// if it were a node. After that every piece of a link spans exactly one column.

export interface SankeyLink { from: string, to: string, value: number | null }
/** A band at one column: which one, and where its top edge is. */
export interface SankeyStop { column: number, top: number }
export interface SankeyNodeBox { id: string, value: number, column: number, top: number, size: number }
export interface SankeyBand {
  /** The place of this link in the list that came in. */
  index: number
  from: string
  to: string
  value: number
  size: number
  /** From its source to its target, with a stop at every column in between. */
  stops: SankeyStop[]
}
export interface SankeyLayout {
  columns: number
  nodes: SankeyNodeBox[]
  bands: SankeyBand[]
  /** Places in the list of the links that would close a loop. They are not drawn. */
  loops: number[]
}

interface Place { id: string | null, value: number, column: number, order: number, size: number, top: number, ins: Piece[], outs: Piece[] }
interface Piece { index: number, value: number, size: number, a: Place, b: Place, aOffset: number, bOffset: number }

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0)

export function layoutSankey(links: SankeyLink[], { height, gap = 16, align = 'edges' }: {
  height: number
  /** Pixels between two nodes. Becomes smaller when they would take over half the height. */
  gap?: number
  /** `edges` puts every last step in the last column, `start` right after the step before it. */
  align?: 'edges' | 'start'
}): SankeyLayout {
  const { used, loops } = withoutLoops(links)
  const columnOf = findColumns(used, align)
  const columns: Place[][] = Array.from({ length: Math.max(0, ...[...columnOf.values()].map(column => column + 1)) }, () => [])
  const addPlace = (id: string | null, column: number, value = 0): Place => {
    const place: Place = { id, value, column, order: columns[column]!.length, size: 0, top: 0, ins: [], outs: [] }
    columns[column]!.push(place)
    return place
  }
  const nodes = new Map([...columnOf].map(([id, column]) => [id, addPlace(id, column)]))

  const chains = used.map(({ from, to, value, index }) => {
    const pieces: Piece[] = []
    const end = nodes.get(to)!
    let a = nodes.get(from)!
    while (a !== end) {
      const b = a.column + 1 === end.column ? end : addPlace(null, a.column + 1, value)
      const piece: Piece = { index, value, size: 0, a, b, aOffset: 0, bOffset: 0 }
      a.outs.push(piece)
      b.ins.push(piece)
      pieces.push(piece)
      a = b
    }
    return { index, from, to, value, pieces }
  })
  for (const node of nodes.values()) {
    node.value = Math.max(total(node.ins.map(piece => piece.value)), total(node.outs.map(piece => piece.value)))
  }

  // One scale for the whole chart: the fullest column decides.
  const most = Math.max(1, ...columns.map(column => column.length))
  const space = Math.max(0, Math.min(gap, most > 1 ? height / 2 / (most - 1) : 0))
  const scale = Math.min(...columns.map(column => (height - space * (column.length - 1)) / total(column.map(place => place.value))))
  for (const place of columns.flat()) {
    place.size = place.value * scale
    for (const piece of place.outs) piece.size = piece.value * scale
  }

  untangle(columns)
  stackPieces(columns)
  settle(columns, height, space)

  return {
    columns: columns.length,
    loops,
    nodes: [...nodes].map(([id, { value, column, top, size }]) => ({ id, value, column, top, size })),
    bands: chains.map(({ pieces, ...link }) => ({
      ...link,
      size: link.value * scale,
      stops: [
        ...pieces.map(({ a, aOffset }) => ({ column: a.column, top: a.top + aOffset })),
        ...pieces.slice(-1).map(({ b, bOffset }) => ({ column: b.column, top: b.top + bOffset })),
      ],
    })),
  }
}

/** Leaves out links without a value and every link that closes a loop. The first link in the list wins. */
function withoutLoops(links: SankeyLink[]) {
  const next = new Map<string, string[]>()
  const loops: number[] = []
  const leadsTo = (from: string, to: string): boolean => {
    const seen = new Set([from])
    for (const id of seen) { // a Set also visits what is added on the way
      if (id === to) return true
      for (const after of next.get(id) ?? []) seen.add(after)
    }
    return false
  }
  const used = links.flatMap(({ from, to, value }, index) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || from == null || to == null) return []
    if (leadsTo(to, from)) {
      loops.push(index)
      return []
    }
    next.set(from, [...next.get(from) ?? [], to])
    return [{ from, to, value, index }]
  })
  return { used, loops }
}

/** The column of a node is the length of the longest path that leads to it. */
function findColumns(links: Array<{ from: string, to: string }>, align: 'edges' | 'start'): Map<string, number> {
  const columns = new Map(links.flatMap(({ from, to }) => [[from, 0], [to, 0]] as Array<[string, number]>))
  const waiting = new Map([...columns.keys()].map(id => [id, 0]))
  const next = new Map<string, string[]>([...columns.keys()].map(id => [id, []]))
  for (const { from, to } of links) {
    next.get(from)!.push(to)
    waiting.set(to, waiting.get(to)! + 1)
  }
  const ready = [...columns.keys()].filter(id => waiting.get(id) === 0)
  for (const id of ready) {
    for (const to of next.get(id)!) {
      columns.set(to, Math.max(columns.get(to)!, columns.get(id)! + 1))
      waiting.set(to, waiting.get(to)! - 1)
      if (waiting.get(to) === 0) ready.push(to)
    }
  }
  if (align === 'edges') {
    const last = Math.max(0, ...columns.values())
    for (const [id, after] of next) if (after.length === 0) columns.set(id, last)
  }
  return columns
}

/** Sorts every column by the average place of its neighbours, back and forth, and keeps the best result. */
function untangle(columns: Place[][]): void {
  let best = columns.map(column => [...column])
  let fewest = crossings(columns)
  for (let sweep = 0; sweep < 16 && fewest > 0; sweep++) {
    const forward = sweep % 2 === 0
    for (const column of forward ? columns.slice(1) : columns.slice(0, -1).reverse()) {
      const wish = new Map(column.map((place) => {
        const pieces = forward ? place.ins : place.outs
        const weight = total(pieces.map(piece => piece.value))
        return [place, weight > 0 ? total(pieces.map(piece => (forward ? piece.a : piece.b).order * piece.value)) / weight : place.order]
      }))
      column.sort((a, b) => wish.get(a)! - wish.get(b)! || a.order - b.order).forEach((place, i) => { place.order = i })
    }
    const now = crossings(columns)
    if (now < fewest) {
      fewest = now
      best = columns.map(column => [...column])
    }
  }
  best.forEach((column, i) => {
    columns[i] = column
    column.forEach((place, order) => { place.order = order })
  })
}

/** How many pairs of bands cross. Counts per column with a Fenwick tree, so many links stay fast. */
function crossings(columns: Place[][]): number {
  let count = 0
  columns.slice(0, -1).forEach((column, c) => {
    const size = columns[c + 1]!.length
    const tree = new Array<number>(size + 1).fill(0)
    let before = 0
    for (const place of column) {
      for (const { b } of place.outs) {
        let notBelow = 0
        for (let i = b.order + 1; i > 0; i -= i & -i) notBelow += tree[i]!
        count += before - notBelow
      }
      for (const { b } of place.outs) {
        for (let i = b.order + 1; i <= size; i += i & -i) tree[i]! += 1
        before++
      }
    }
  })
  return count
}

/** Bands leave and arrive in the order of what is at their other end, without space in between. */
function stackPieces(columns: Place[][]): void {
  for (const place of columns.flat()) {
    let at = 0
    for (const piece of place.outs.sort((p, q) => p.b.order - q.b.order || p.index - q.index)) {
      piece.aOffset = at
      at += piece.size
    }
    at = 0
    for (const piece of place.ins.sort((p, q) => p.a.order - q.a.order || p.index - q.index)) {
      piece.bOffset = at
      at += piece.size
    }
  }
}

/** Moves nodes to where their bands run as level as possible, without changing the order. */
function settle(columns: Place[][], height: number, space: number): void {
  for (const column of columns) place(column, column.map(() => height / 2), height, space)
  for (let sweep = 0; sweep < 24; sweep++) {
    for (const column of sweep % 2 === 0 ? columns : [...columns].reverse()) {
      place(column, column.map((node) => {
        const weight = total(node.ins.map(piece => piece.value)) + total(node.outs.map(piece => piece.value))
        const wish = total(node.ins.map(({ a, aOffset, bOffset, value }) => (a.top + aOffset - bOffset) * value))
          + total(node.outs.map(({ b, aOffset, bOffset, value }) => (b.top + bOffset - aOffset) * value))
        return wish / weight
      }), height, space)
    }
  }
}

/**
 * Gives a column the tops closest to `wishes` that keep the order and the space.
 * Nodes that want the same spot form a group, and the group takes the average.
 */
function place(column: Place[], wishes: number[], height: number, space: number): void {
  const groups: Array<{ sum: number, weight: number, count: number }> = []
  const offsets: number[] = []
  let offset = 0
  column.forEach((node, i) => {
    offsets.push(offset)
    let group = { sum: (wishes[i]! - offset) * node.value, weight: node.value, count: 1 }
    offset += node.size + space
    while (groups.length > 0 && groups.at(-1)!.sum / groups.at(-1)!.weight >= group.sum / group.weight) {
      const above = groups.pop()!
      group = { sum: above.sum + group.sum, weight: above.weight + group.weight, count: above.count + group.count }
    }
    groups.push(group)
  })
  const room = Math.max(0, height - (offset - space))
  let i = 0
  for (const { sum, weight, count } of groups) {
    const top = Math.min(room, Math.max(0, sum / weight))
    for (const end = i + count; i < end; i++) column[i]!.top = top + offsets[i]!
  }
}

/** Everything that is connected to a node or a band: all steps before it and all steps after it. */
export function connected(bands: SankeyBand[], start: { node: string } | { band: number }): { nodes: Set<string>, bands: Set<number> } {
  const own = 'band' in start ? bands.find(band => band.index === start.band) : undefined
  const lit = new Set<number>(own ? [own.index] : [])
  const nodes = new Set<string>()
  const walk = (first: string | undefined, onwards: boolean) => {
    const seen = new Set(first === undefined ? [] : [first])
    for (const id of seen) {
      nodes.add(id)
      for (const band of bands) {
        if ((onwards ? band.from : band.to) !== id) continue
        lit.add(band.index)
        seen.add(onwards ? band.to : band.from)
      }
    }
  }
  walk('node' in start ? start.node : own?.to, true)
  walk('node' in start ? start.node : own?.from, false)
  return { nodes, bands: lit }
}
