// The maths of a box plot. No Vue and no browser, so it also runs on the server.
const round = (value: number) => Math.round(value * 100) / 100
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** A box that is already worked out. `min` and `max` are the ends of the whiskers. */
export interface BoxSummary { min: number, q1: number, median: number, q3: number, max: number, outliers?: number[], mean?: number, count?: number }
export type Whisker = 'range' | 'iqr'

export interface BoxStats {
  low: number
  q1: number
  median: number
  q3: number
  high: number
  /** NaN when nobody knows it. */
  mean: number
  count: number
  /** Beyond the whiskers, from low to high. */
  outliers: number[]
  /** Every value, from low to high. Empty for a summary. */
  values: number[]
}

/** The value at `part` (0 to 1) of a sorted list, between two values when it falls there. */
function quantile(sorted: number[], part: number): number {
  const at = (sorted.length - 1) * part
  const before = sorted[Math.floor(at)]!
  const after = sorted[Math.ceil(at)]!
  const t = at - Math.floor(at)
  return before * (1 - t) + after * t
}

/** Works out a box from raw values or a summary. Null when there is nothing to draw. */
export function boxStats(raw: unknown, whisker: Whisker): BoxStats | null {
  if (Array.isArray(raw)) {
    const values = raw.filter(isNumber).sort((a, b) => a - b)
    if (values.length === 0) return null
    const [q1, median, q3] = [quantile(values, 0.25), quantile(values, 0.5), quantile(values, 0.75)]
    const reach = whisker === 'range' ? Number.POSITIVE_INFINITY : (q3 - q1) * 1.5
    const within = values.filter(value => value >= q1 - reach && value <= q3 + reach)
    return {
      q1, median, q3, values,
      // The outermost value can lie inside the box. Then there is no whisker.
      low: Math.min(q1, within[0] ?? q1),
      high: Math.max(q3, within.at(-1) ?? q3),
      // Not a sum: that could become too large.
      mean: values.reduce((mean, value, i) => mean + (value / (i + 1) - mean / (i + 1)), 0),
      count: values.length,
      outliers: values.filter(value => value < q1 - reach || value > q3 + reach),
    }
  }
  if (typeof raw !== 'object' || raw === null) return null
  const box = raw as Partial<BoxSummary>
  const five = [box.min, box.q1, box.median, box.q3, box.max]
  if (!five.every(isNumber)) return null
  const [low, q1, median, q3, high] = five.sort((a, b) => a - b) as [number, number, number, number, number]
  const outliers = (Array.isArray(box.outliers) ? box.outliers : []).filter(isNumber).sort((a, b) => a - b)
  const all = whisker === 'range'
  return {
    q1, median, q3,
    low: all ? Math.min(low, outliers[0] ?? low) : low,
    high: all ? Math.max(high, outliers.at(-1) ?? high) : high,
    mean: isNumber(box.mean) ? box.mean : Number.NaN,
    count: isNumber(box.count) ? box.count : Number.NaN,
    outliers: all ? [] : outliers,
    values: [],
  }
}

/** At most `most` values of a sorted list, spread evenly, with both ends. */
export const thinOut = (values: number[], most: number): number[] => values.length <= most
  ? values
  : Array.from({ length: most }, (_, i) => values[Math.round(i * (values.length - 1) / (most - 1))]!)

/**
 * Where a value is while its box glides. `from` and `to` are the five numbers of
 * the box, at the end and now. So the dots travel with the box, however many there are.
 */
export function carry(value: number, from: number[], to: number[]): number {
  if (value <= from[0]!) return to[0]! + value - from[0]!
  for (let i = 1; i < from.length; i++) {
    if (value > from[i]!) continue
    const span = from[i]! - from[i - 1]!
    return span > 0 ? to[i - 1]! + (value - from[i - 1]!) / span * (to[i]! - to[i - 1]!) : to[i]!
  }
  return to.at(-1)! + value - from.at(-1)!
}

/** Turns a place along the scale and one across it into "x,y". */
const placer = (horizontal: boolean) => (along: number, across: number) => horizontal ? `${round(along)},${round(across)}` : `${round(across)},${round(along)}`

/** The `d` of a box with round corners. `from` and `to` run along the scale, `side` is its first edge across it. */
export function boxPath(from: number, to: number, side: number, thickness: number, radius: number, horizontal: boolean): string {
  const at = placer(horizontal)
  const [start, end] = [Math.min(from, to), Math.max(from, to)]
  const far = side + thickness
  const r = Math.max(0, Math.min(radius, thickness / 2, (end - start) / 2))
  if (r < 0.01) return `M${at(start, side)}L${at(end, side)}L${at(end, far)}L${at(start, far)}Z`
  return `M${at(start + r, side)}L${at(end - r, side)}Q${at(end, side)} ${at(end, side + r)}L${at(end, far - r)}Q${at(end, far)} ${at(end - r, far)}`
    + `L${at(start + r, far)}Q${at(start, far)} ${at(start, far - r)}L${at(start, side + r)}Q${at(start, side)} ${at(start + r, side)}Z`
}

/** A line across the scale, `half` to both sides of `middle`. */
export function crossPath(along: number, middle: number, half: number, horizontal: boolean): string {
  const at = placer(horizontal)
  return `M${at(along, middle - half)}L${at(along, middle + half)}`
}

/** A line along the scale. Empty when it has no length. */
export function alongPath(from: number, to: number, middle: number, horizontal: boolean): string {
  const at = placer(horizontal)
  return Math.abs(to - from) < 0.01 ? '' : `M${at(from, middle)}L${at(to, middle)}`
}

export function diamondPath(along: number, middle: number, half: number, horizontal: boolean): string {
  const at = placer(horizontal)
  return `M${at(along - half, middle)}L${at(along, middle + half)}L${at(along + half, middle)}L${at(along, middle - half)}Z`
}

/** Open circles in one path. */
export function ringsPath(alongs: number[], middle: number, radius: number, horizontal: boolean): string {
  const at = placer(horizontal)
  const r = round(radius)
  return alongs.map(along => `M${at(along, middle - r)}A${r},${r} 0 1 1 ${at(along, middle + r)}A${r},${r} 0 1 1 ${at(along, middle - r)}Z`).join('')
}

/** Dots in one path, for round line ends. Spread evenly across `room`, always the same way. */
export function dotsPath(alongs: number[], side: number, room: number, horizontal: boolean): string {
  const at = placer(horizontal)
  return alongs.map((along, i) => `M${at(along, side + (alongs.length > 1 ? (i * 0.618034 + 0.5) % 1 : 0.5) * room)}h0`).join('')
}

/** How far one step of the entrance is: from 0 at `from` to 1 at `to`. */
export function stage(progress: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (progress - from) / (to - from)))
  return 1 - (1 - t) ** 3
}

/**
 * About how wide a text of 12px is. Looks at each letter, because names often
 * have capitals, which are wider than the digits along a scale.
 */
export function textWidth(text: string): number {
  let width = 0
  for (const letter of text) {
    if (letter > '\u2E80') width += 12.5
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
