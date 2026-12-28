// The maths of the steps, their shapes and their names. No Vue and no browser, so it also runs on the server.
export type StepRow = Record<string, string | number | boolean | null | undefined>
/** same: a change of zero. missing: nobody knows the change. */
export type StepKind = 'up' | 'down' | 'same' | 'total' | 'missing'
export interface Step {
  name: string
  kind: StepKind
  /** Where the bar starts and ends. A total runs from zero. NaN when missing. */
  from: number
  to: number
  /** The running total after this step. */
  after: number
  /** For a total with a number of its own: how much that is more than the steps before it add up to. */
  difference: number
}

/** Without the crumbs of 0.1 + 0.2. */
const tidy = (value: number) => Number(value.toPrecision(15))
const numberOf = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN

/**
 * Adds everything up. A total shows the running total, unless it has a number of
 * its own: then that number counts, and the steps after it go on from there.
 */
export function stepsOf(rows: StepRow[], x: string, y: string, finalTotal?: string): Step[] {
  let sum = 0
  const steps = rows.map((row, i): Step => {
    const name = String(row[x] ?? '')
    const value = numberOf(row[y])
    if (row.total === true) {
      const own = Number.isNaN(value) ? sum : value
      const gap = tidy(own - sum)
      const difference = i === 0 || Math.abs(gap) <= Math.max(Math.abs(own), Math.abs(sum)) * 1e-9 ? 0 : gap
      sum = own
      return { name, kind: 'total', from: 0, to: sum, after: sum, difference }
    }
    if (Number.isNaN(value)) return { name, kind: 'missing', from: value, to: value, after: sum, difference: 0 }
    const from = sum
    sum = tidy(sum + value)
    return { name, kind: value > 0 ? 'up' : value < 0 ? 'down' : 'same', from, to: sum, after: sum, difference: 0 }
  })
  if (finalTotal !== undefined && steps.length > 0 && steps.at(-1)!.kind !== 'total') steps.push({ name: finalTotal, kind: 'total', from: 0, to: sum, after: sum, difference: 0 })
  return steps
}

/** How long a bar takes, when the next one starts after 1. */
const BAR = 1.5
/** How far step `i` is during the entrance: its bar, and then the connector that reaches the next step just in time. */
export function stepProgress(progress: number, i: number, count: number): { bar: number, connector: number } {
  if (progress >= 1) return { bar: 1, connector: 1 }
  const time = progress * (count - 1 + BAR) - i
  const part = (from: number, length: number) => Math.min(1, Math.max(0, (time - from) / length))
  return { bar: 1 - (1 - part(0, BAR)) ** 3, connector: part(0.65, 0.35) }
}

const short = (value: number) => Math.round(value * 100) / 100

/** A bar from `from` to `to` along the scale, with round corners at `to` only. `side` is its place across the scale. */
export function stepPath(from: number, to: number, side: number, thickness: number, radius: number, horizontal: boolean): string {
  const length = to - from
  if (Math.abs(length) < 0.01 || !(thickness > 0)) return ''
  const r = Math.max(0, Math.min(radius, thickness / 2, Math.abs(length)))
  const shoulder = to - Math.sign(length) * r
  const move = (letter: string, ...points: Array<[number, number]>) =>
    letter + points.map(([along, across]) => horizontal ? `${short(along)},${short(across)}` : `${short(across)},${short(along)}`).join(' ')
  const other = side + thickness
  return [
    move('M', [from, side]), move('L', [shoulder, side]), move('Q', [to, side], [to, side + r]),
    move('L', [to, other - r]), move('Q', [to, other], [shoulder, other]), move('L', [from, other]), 'Z',
  ].join('')
}

const WIDTHS: Array<[RegExp, number]> = [[/[\u2E80-\uFFFF]/, 12.5], [/[MW@%mw—…]/, 11.4], [/[A-Z−+€$&=]/, 8.8], [/[\s.,:;'’|!()ijlrtfI]/, 4.8]]
/** About how wide a text of 12px is, letter by letter. A little generous. */
export const wideAs = (text: string): number =>
  Math.ceil([...text].reduce((sum, letter) => sum + (WIDTHS.find(([letters]) => letters.test(letter))?.[1] ?? 7.5), 0))
export const widestOf = (texts: string[]): number => texts.reduce((most, text) => Math.max(most, wideAs(text)), 0)

/** Cuts a text off with "…" when it is wider than `width`. */
export function shorten(text: string, width: number): string {
  if (wideAs(text) <= width) return text
  const letters = [...text]
  while (letters.length > 1 && wideAs(`${letters.join('').trimEnd()}…`) > width) letters.pop()
  return `${letters.join('').trimEnd()}…`
}

/** Puts a name on at most `most` lines. `whole` is false when something had to go. */
export function foldName(name: string, width: number, most: number): { lines: string[], whole: boolean } {
  const lines: string[] = []
  let line = ''
  for (const word of name.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word
    if (!line || wideAs(longer) <= width) line = longer
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  const kept = lines.length > most ? [...lines.slice(0, most - 1), lines.slice(most - 1).join(' ')] : lines
  const cut = kept.map(text => shorten(text, width))
  return { lines: cut, whole: cut.every((text, i) => text === kept[i]) }
}
