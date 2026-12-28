// The shapes of an area chart. No Vue and no browser, so it also runs on the server.
import { linePath } from '../_shared/chart'
import type { ChartCurve } from '../_shared/chart'

export interface Layer {
  /** The y of the edge at the value, per point. NaN is a gap. */
  far: number[]
  /** The y of the edge nearest to zero, per point. */
  base: number[]
  /** The edge at the value. */
  line: string
  /** Where it rests on another layer. */
  under: string
  /** The filled shape between both edges. */
  area: string
  /** Points without neighbours: they have no width, so they need a dot. */
  alone: number[]
}

const PIECES: Record<ChartCurve, RegExp> = { natural: /C[^C]*/g, smooth: /C[^C]*/g, straight: /L[^L]*/g, step: /H[^HV]*V[^HV]*H[^HV]*/g }

/** One edge between two points, as text for in a path: from left to right and back. */
interface Edge { go: string[], back: string[] }

/**
 * Every layer as a shape. `heights` holds the thickness per layer and point, in
 * pixels, and `zero` the y of the zero line. Layers with `down` are piled below
 * zero, the others above it. `together` 1 piles them up and 0 puts them all on zero.
 * An edge is made once and used by both layers, so there is never a crack in between.
 */
export function stackLayers(xs: number[], heights: number[][], zero: number, down: boolean[], curve: ChartCurve, together: number): Layer[] {
  const piles = new Map<boolean, { ys: number[], edge: Edge | null }>()
  return heights.map((height, layer) => {
    const below = piles.get(down[layer]!) ?? { ys: xs.map(() => zero), edge: null }
    const base = together === 1 ? below.ys : below.ys.map(y => zero + (y - zero) * together)
    const far = base.map((y, i) => y - height[i]!)
    const sameEdge = together === 1 ? below.edge : null
    const under = sameEdge ?? makeEdge(xs, base, far, curve)
    const edge = makeEdge(xs, far, far, curve)
    for (let i = 0; i < xs.length - 1; i++) {
      // Nothing here: follow the edge below, or a sliver would show between the two curves.
      if (height[i] !== 0 || height[i + 1] !== 0) continue
      edge.go[i] = under.go[i]!
      edge.back[i] = under.back[i]!
    }
    // With missing values the pile continues as if this layer were not there.
    piles.set(down[layer]!, { ys: below.ys.map((y, i) => y - height[i]!), edge })

    const result: Layer = { far, base, line: '', under: '', area: '', alone: [] }
    for (const [first, last] of partsOf(far)) {
      if (first === last) {
        result.alone.push(first)
        continue
      }
      const line = `M${at(xs[first]!, far[first]!)}${edge.go.slice(first, last).join('')}`
      result.line += line
      for (let i = first; i < last; i++) {
        if (base[i] !== zero || base[i + 1] !== zero) result.under += `M${at(xs[i]!, base[i]!)}${under.go[i]}`
      }
      result.area += `${line}L${at(xs[last]!, base[last]!)}${under.back.slice(first, last).reverse().join('')}Z`
    }
    return result
  })
}

const at = (x: number, y: number) => `${Math.round(x * 100) / 100},${Math.round(y * 100) / 100}`

/** The first and last index of every row of points without a gap. */
function partsOf(ys: number[]): Array<[number, number]> {
  const parts: Array<[number, number]> = []
  ys.forEach((y, i) => {
    if (!Number.isFinite(y)) return
    if (i > 0 && Number.isFinite(ys[i - 1])) parts.at(-1)![1] = i
    else parts.push([i, i])
  })
  return parts
}

function makeEdge(xs: number[], ys: number[], known: number[], curve: ChartCurve): Edge {
  const edge: Edge = { go: xs.map(() => ''), back: xs.map(() => '') }
  for (const [first, last] of partsOf(known)) {
    const points = xs.slice(first, last + 1).map((x, i) => ({ x, y: ys[first + i]! }))
    linePath(points, curve).match(PIECES[curve])?.forEach((piece, i) => { edge.go[first + i] = piece })
    linePath(points.reverse(), curve).match(PIECES[curve])?.forEach((piece, i) => { edge.back[last - 1 - i] = piece })
  }
  return edge
}
