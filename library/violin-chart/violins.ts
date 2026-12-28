// The maths of a violin and its name. No Vue and no browser, so it also runs on the server.
const round = (value: number) => Math.round(value * 100) / 100

/** How many places along a violin have a width. */
export const STEPS = 72
/** How far the shape runs on past the last value, in times the bandwidth. */
const TAIL = 2.5
/** More values than this don't change the shape, only the time it takes. */
const ENOUGH = 2000

export interface ViolinSummary {
  /** Places along the scale, from low to high, and how wide the shape is there: 0 to 1. */
  positions: number[]
  widths: number[]
  low: number
  lower: number
  median: number
  upper: number
  high: number
  count: number
  /** The values, from low to high. */
  sorted: number[]
}

/** The usable numbers, from low to high. */
export function clean(values: unknown): number[] {
  return Array.isArray(values)
    ? values.filter((value): value is number => typeof value === 'number' && Math.abs(value) <= 1e100).sort((a, b) => a - b)
    : []
}

/** The value below which `part` (0 to 1) of the sorted values lie. */
export function quantile(sorted: number[], part: number): number {
  if (sorted.length === 0) return Number.NaN
  const at = (sorted.length - 1) * part
  const [below, above] = [sorted[Math.floor(at)]!, sorted[Math.ceil(at)]!]
  return below + (above - below) * (at - Math.floor(at))
}

/** An even selection of at most `most` values, always with the lowest and the highest. */
export const thin = (sorted: number[], most: number): number[] => sorted.length <= most
  ? sorted
  : Array.from({ length: most }, (_, i) => sorted[Math.round(i * (sorted.length - 1) / (most - 1))]!)

/**
 * How far one value spreads out: Silverman's rule of thumb. It looks at the middle half too,
 * so a few extreme values don't make everything vague. 0 when all values are equal.
 */
export function bandwidthOf(sorted: number[]): number {
  if (sorted.length < 2) return 0
  const mean = sorted.reduce((sum, value) => sum + value / sorted.length, 0)
  const spread = Math.sqrt(sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (sorted.length - 1))
  const middle = (quantile(sorted, 0.75) - quantile(sorted, 0.25)) / 1.34
  return 0.9 * (middle > 0 ? Math.min(spread, middle) : spread) * sorted.length ** -0.2
}

/** How close together the values are at `at`: the average of one Gaussian curve per value. */
export function densityAt(sorted: number[], at: number, bandwidth: number): number {
  let sum = 0
  for (const value of sorted) {
    const distance = (at - value) / bandwidth
    if (Math.abs(distance) < 6) sum += Math.exp(-0.5 * distance * distance)
  }
  return sum / (sorted.length * bandwidth * Math.sqrt(2 * Math.PI))
}

/**
 * The shape and the numbers of one list. Null without any numbers. `bandwidth` 0 is automatic,
 * `cut` stops at the lowest and highest value, `span` is how far all values of the chart are apart.
 */
export function summarise(values: unknown, { bandwidth, cut, span }: { bandwidth: number, cut: boolean, span: number }): ViolinSummary | null {
  const sorted = clean(values)
  if (sorted.length === 0) return null
  const [low, high] = [sorted[0]!, sorted.at(-1)!]
  const numbers = { low, lower: quantile(sorted, 0.25), median: quantile(sorted, 0.5), upper: quantile(sorted, 0.75), high, count: sorted.length, sorted }
  // Smoother than half of the whole chart says nothing any more, and would push the values together.
  const smooth = bandwidth > 0 ? Math.min(bandwidth, span / 2) : bandwidthOf(sorted)
  // Equal values have no spread to show: they become a line.
  if (low === high || !(smooth > 0)) return { ...numbers, positions: Array.from({ length: STEPS }, () => numbers.median), widths: Array.from({ length: STEPS }, () => 1) }

  let from = cut ? low : low - TAIL * smooth
  let to = cut ? high : high + TAIL * smooth
  // Times, prices and lengths can't be negative, so the shape doesn't suggest it either.
  if (low >= 0) from = Math.max(0, from)
  if (high <= 0) to = Math.min(0, to)
  // Even steps give the smoothest line. When a far outlier makes those too large to see the
  // bumps, half of the places go to where the values are.
  const even = (to - from) / (STEPS - 1) < smooth / 2 ? STEPS : STEPS / 2
  const positions = [
    ...Array.from({ length: even }, (_, i) => i === even - 1 ? to : from + (to - from) * i / (even - 1)),
    ...Array.from({ length: STEPS - even }, (_, i) => quantile(sorted, (i + 0.5) / (STEPS - even))),
  ].sort((a, b) => a - b)
  const sample = thin(sorted, ENOUGH)
  const densities = positions.map(position => densityAt(sample, position, smooth))
  const most = Math.max(...densities)
  return { ...numbers, positions, widths: densities.map(density => most > 0 ? density / most : 0) }
}

/** How wide the shape is at `at`, 0 to 1. 0 outside of it. */
export function widthAt(at: number, positions: number[], widths: number[]): number {
  const next = positions.findIndex(position => position >= at)
  if (next === -1) return 0
  const [a, b] = [positions[next - 1], positions[next]!]
  if (b === at) return widths[next]!
  if (a === undefined) return 0
  return widths[next - 1]! + (widths[next]! - widths[next - 1]!) * (at - a) / (b - a)
}

export interface ViolinShape {
  /** Pixels along the scale, and the width (0 to 1) at each. */
  along: number[]
  widths: number[]
  /** The centre line, across the scale, and how far the shape reaches before and after it. */
  centre: number
  before: number
  after: number
  horizontal: boolean
}

/** The `d` of a violin. A side of 0 pixels becomes a straight edge along the centre line. */
export function violinPath({ along, widths, centre, before, after, horizontal }: ViolinShape): string {
  if (along.length === 0 || !along.every(Number.isFinite)) return ''
  const write = (a: number, across: number) => horizontal ? `${round(a)},${round(across)}` : `${round(across)},${round(a)}`
  const edge = (reach: number, places: number[]) => {
    if (reach === 0) return [places[0]!, places.at(-1)!].map(i => `L${write(along[i]!, centre)}`).join('')
    // Through the middle between two places, with the place itself as the bend: always smooth.
    const at = (i: number): [number, number] => [along[i]!, centre + widths[i]! * reach]
    let path = `L${write(...at(places[0]!))}`
    for (let p = 1; p < places.length - 1; p++) {
      const [here, next] = [at(places[p]!), at(places[p + 1]!)]
      path += `Q${write(...here)} ${write((here[0] + next[0]) / 2, (here[1] + next[1]) / 2)}`
    }
    return `${path}L${write(...at(places.at(-1)!))}`
  }
  const order = along.map((_, i) => i)
  return `M${edge(after, order).slice(1)}${edge(-before, [...order].reverse())}Z`
}

/**
 * About how wide a text of 12px is. Looks at each letter, because names often
 * have capitals, which are wider than the digits along a scale.
 */
export function textWidth(text: string): number {
  let width = 0
  for (const letter of text) {
    if (letter > '\u2e80') width += 12.5
    else if (/[mwMW@%—…]/.test(letter)) width += 11.5
    else if (/[A-Z&+=<>−€$]/.test(letter)) width += 8.8
    else if (/[iljtfrI.,:;'’|()\s]/.test(letter)) width += 4.8
    else width += 7.6
  }
  return Math.ceil(width)
}
/** The width of the widest text. */
export const widest = (texts: string[]): number => texts.reduce((most, text) => Math.max(most, textWidth(text)), 0)

/** Splits a name into lines of at most `width` pixels. What doesn't fit in `most` lines becomes "…". */
export function wrapName(name: string, width: number, most: number): string[] {
  const fits = (text: string) => textWidth(text) <= width
  const cut = (text: string) => {
    let short = text
    while (short.length > 1 && !fits(`${short}…`)) short = short.slice(0, -1)
    return `${short.trimEnd()}…`
  }
  const lines: string[] = []
  for (const word of name.split(/\s+/).filter(Boolean)) {
    const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word
    if (lines.length > 0 && fits(longer)) lines[lines.length - 1] = longer
    else if (lines.length < most) lines.push(word)
    else {
      lines[lines.length - 1] = cut(longer)
      break
    }
  }
  return lines.map(line => fits(line) ? line : cut(line))
}
