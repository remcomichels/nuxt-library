// The maths of a bar and its name. No Vue and no browser, so it also runs on the server.
const round = (value: number) => Math.round(value * 100) / 100

export interface BarShape {
  /** Where it starts (the side of zero) and ends, in pixels along the scale. */
  from: number
  to: number
  /** Its place across the scale. */
  side: number
  thickness: number
  radius: number
  horizontal: boolean
}

/** The `d` of a bar with a square base and a rounded end. Empty when it has no length. */
export function barPath({ from, to, side, thickness, radius, horizontal }: BarShape): string {
  const length = Math.abs(to - from)
  if (!(length > 0.01) || !(thickness > 0)) return ''
  const r = Math.max(0, Math.min(radius, thickness / 2, length))
  const shoulder = to - Math.sign(to - from) * r
  const far = side + thickness
  const at = (along: number, across: number) => horizontal ? `${round(along)},${round(across)}` : `${round(across)},${round(along)}`
  const end = r > 0
    ? `L${at(shoulder, side)}Q${at(to, side)} ${at(to, side + r)}L${at(to, far - r)}Q${at(to, far)} ${at(shoulder, far)}`
    : `L${at(to, side)}L${at(to, far)}`
  return `M${at(from, side)}${end}L${at(from, far)}Z`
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
