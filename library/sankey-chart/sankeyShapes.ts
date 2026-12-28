// How a band is drawn, and where it is at a certain x. No Vue and no browser.

/** One piece of a band: it goes from the top edge at `x0,y0` to the one at `x1,y1`. */
export interface SankeyPiece { x0: number, y0: number, x1: number, y1: number }

/** How much of a column the round front of a band takes while it is still running. */
export const FRONT = 0.4

const round = (value: number) => Math.round(value * 100) / 100
const bezier = (a: number, b: number, c: number, d: number, t: number) =>
  a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t ** 2 * (1 - t) + d * t ** 3
const pointAt = ({ x0, y0, x1, y1 }: SankeyPiece, bend: number, t: number) => {
  const pull = (x1 - x0) * bend
  return { x: bezier(x0, x0 + pull, x1 - pull, x1, t), y: bezier(y0, y0, y1, y1, t) }
}

/** The `d` of a whole band. */
export function bandPath(pieces: SankeyPiece[], size: number, bend: number): string {
  if (pieces.length === 0) return ''
  const curve = (x0: number, y0: number, x1: number, y1: number) => {
    const pull = (x1 - x0) * bend
    return `L${round(x0)},${round(y0)}C${round(x0 + pull)},${round(y0)} ${round(x1 - pull)},${round(y1)} ${round(x1)},${round(y1)}`
  }
  const above = pieces.map(({ x0, y0, x1, y1 }) => curve(x0, y0, x1, y1)).join('')
  const below = [...pieces].reverse().map(({ x0, y0, x1, y1 }) => curve(x1, y1 + size, x0, y0 + size)).join('')
  return `M${above.slice(1)}${below}Z`
}

/**
 * The `d` of a band that is still running. `front` is how many pieces it has
 * done; the band gets its full thickness `FRONT` behind that.
 */
export function runningPath(pieces: SankeyPiece[], size: number, bend: number, front: number, samples = 16): string {
  if (front <= 0) return ''
  if (front >= pieces.length + FRONT) return bandPath(pieces, size, bend)
  const above: string[] = []
  const below: string[] = []
  pieces.forEach((piece, i) => {
    const until = Math.min(1, front - i)
    if (until <= 0) return
    for (let s = 0; s <= samples; s++) {
      // Closer together towards the tip, so that it looks round.
      const t = until * (until < 1 ? 1 - (1 - s / samples) ** 2 : s / samples)
      const { x, y } = pointAt(piece, bend, t)
      const thickness = Math.sqrt(1 - (1 - Math.min(1, Math.max(0, front - i - t) / FRONT)) ** 2)
      above.push(`${round(x)},${round(y + size * (1 - thickness) / 2)}`)
      below.push(`${round(x)},${round(y + size * (1 + thickness) / 2)}`)
    }
  })
  return `M${above.join('L')}L${below.reverse().join('L')}Z`
}

/** The top edge of a band at `x`, or null when the band isn't there. */
export function bandTopAt(pieces: SankeyPiece[], bend: number, x: number): number | null {
  const first = pieces[0]
  if (!first || x < first.x0 || x > pieces.at(-1)!.x1) return null
  const piece = pieces.find(({ x1 }) => x <= x1)!
  if (x <= piece.x0) return piece.y0 // straight on, past a node
  let [low, high] = [0, 1]
  for (let i = 0; i < 20; i++) {
    const middle = (low + high) / 2
    if (pointAt(piece, bend, middle).x < x) low = middle
    else high = middle
  }
  return pointAt(piece, bend, high).y
}
