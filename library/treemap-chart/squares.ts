// Rectangles that fill a box, each as large as its number and as square as possible.
import type { Box } from './polygon'

/**
 * One box per size, in the same order. Sizes must be positive. `ranks` keeps
 * boxes in their place when the sizes change: the highest rank comes first,
 * unless that gives thin strips.
 */
export function squares(sizes: number[], box: Box, ranks = sizes): Box[] {
  const inOrder = (by: number[]) => fill(sizes, box, sizes.map((_, i) => i).sort((a, b) => by[b]! - by[a]! || a - b))
  const best = inOrder(sizes)
  if (ranks === sizes) return best
  const steady = inOrder(ranks)
  return thinnest(steady) > Math.max(4, thinnest(best) * 1.5) ? best : steady
}

const thinnest = (boxes: Box[]) => Math.max(...boxes.map(({ width, height }) => Math.max(width / height, height / width)))

function fill(sizes: number[], box: Box, order: number[]): Box[] {
  const boxes: Box[] = sizes.map(() => ({ x: box.x, y: box.y, width: 0, height: 0 }))
  let left = { ...box }
  let total = sizes.reduce((sum, size) => sum + size, 0)
  let from = 0

  while (from < order.length && total > 0) {
    // A strip along the short side. It takes in the next size for as long as its worst box gets squarer.
    const short = Math.min(left.width, left.height)
    const each = left.width * left.height / total
    let [to, sum, worst] = [from, 0, Infinity]
    while (to < order.length) {
      const next = sum + sizes[order[to]!]!
      const thick = next * each / short
      const longs = order.slice(from, to + 1).map(i => sizes[i]! * each / thick)
      const [largest, smallest] = [Math.max(...longs), Math.min(...longs)]
      const shape = Math.max(largest / thick, thick / smallest)
      if (!(shape <= worst) && to > from) break
      ;[sum, worst] = [next, shape]
      to++
    }
    const isLast = to >= order.length
    const upright = left.width >= left.height
    const thick = isLast ? (upright ? left.width : left.height) : sum * each / short
    let at = 0
    for (const i of order.slice(from, to)) {
      const long = sizes[i]! / sum * short
      boxes[i] = upright
        ? { x: left.x, y: left.y + at, width: thick, height: long }
        : { x: left.x + at, y: left.y, width: long, height: thick }
      at += long
    }
    left = upright
      ? { ...left, x: left.x + thick, width: Math.max(0, left.width - thick) }
      : { ...left, y: left.y + thick, height: Math.max(0, left.height - thick) }
    total = isLast ? 0 : total - sum
    from = to
  }
  return boxes
}
