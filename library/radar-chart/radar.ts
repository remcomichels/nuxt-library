// Where everything in a radar goes. No Vue and no browser, so it also runs on the server.
import { linePath, onCircle } from '../_shared/chart'
import type { ChartPoint } from '../_shared/chart'

const FONT_SIZE = 12
const LINE_HEIGHT = 15
/** Room between the grid and the names. */
const GAP = 14

export interface RadarName {
  lines: string[]
  x: number
  /** The baseline of the first line. */
  y: number
  anchor: 'start' | 'middle' | 'end'
  left: number
  right: number
  top: number
  bottom: number
}

const widthOf = (text: string) => [...text].reduce((sum, letter) =>
  sum + (/[\u1100-\uffff]|\p{Emoji_Presentation}/u.test(letter) ? 1.05 : /[MW@%mw]/.test(letter) ? 0.95 : /[A-Z]/.test(letter) ? 0.74 : /[iljtfrI1.,:;'| -]/.test(letter) ? 0.38 : 0.6), 0) * FONT_SIZE

/** Splits a name into lines that fit. `broken` when a word had to be cut in two. */
function wrap(name: string, room: number, maxLines: number): { lines: string[], broken: boolean, cut: boolean } {
  const lines: string[] = []
  let line = ''
  let broken = false
  // "Long-distance run" may go to the next line after the hyphen as well as at the space.
  for (const [, space, part] of name.trim().matchAll(/(\s*)([^\s\-/]*[-/]*)/g)) {
    let word = part!
    if (!word) continue
    const joined = line + (space ? ' ' : '') + word
    if (line && widthOf(joined) <= room) {
      line = joined
      continue
    }
    if (line) lines.push(line)
    while (widthOf(word) > room && [...word].length > 1) {
      const letters = [...word]
      let size = letters.length - 1
      while (size > 1 && widthOf(`${letters.slice(0, size).join('')}-`) > room) size--
      // Never one or two lonely letters on the next line.
      if (size > 5) size = Math.min(size, letters.length - 3)
      lines.push(`${letters.slice(0, size).join('')}-`)
      word = letters.slice(size).join('')
      broken = true
    }
    line = word
  }
  if (line) lines.push(line)
  const cut = lines.length > maxLines
  if (cut) {
    let last = lines[maxLines - 1]!.replace(/-$/, '')
    while (last && widthOf(`${last}…`) > room) last = [...last].slice(0, -1).join('')
    lines.splice(maxLines - 1, Infinity, `${last.trimEnd()}…`)
  }
  return { lines, broken, cut }
}

const overlap = (a: RadarName, b: RadarName) => a.left < b.right + 4 && b.left < a.right + 4 && a.top < b.bottom && b.top < a.bottom

export interface RadarLayout { cx: number, cy: number, radius: number, names: RadarName[] }

/**
 * The largest radar whose names all fit around it. Prefers whole words; on a
 * narrow page it cuts long words in two, and only then shortens names.
 */
export function radarLayout(names: string[], width: number, height: number, round: boolean): RadarLayout {
  const count = names.length
  const cx = width / 2
  const size = Math.min(width, height)

  function tryRadius(radius: number, maxLines: number, leastRoom: number) {
    let perfect = true
    let fits = true
    let top = -radius
    let bottom = radius
    if (!round) bottom = Math.max(...names.map((_, i) => onCircle(0, 0, radius, i / count).y))
    const placed = names.map((name, i): RadarName => {
      const direction = onCircle(0, 0, 1, i / count)
      const middle = Math.abs(direction.x) < 0.01
      const x = middle ? cx : cx + direction.x * (radius + GAP)
      const beside = count > 4 ? Math.sin(Math.PI * 2 / count) * (radius + GAP) - 6 : cx
      const room = middle ? 2 * Math.min(cx, beside) : direction.x > 0 ? width - x : x
      if (name.trim() && room < leastRoom) fits = false
      const { lines, broken, cut } = wrap(name, Math.max(room - 1, FONT_SIZE), maxLines)
      if (broken || cut) perfect = false
      if (cut) fits = false
      const wide = Math.max(0, ...lines.map(widthOf))
      const high = lines.length * LINE_HEIGHT
      // Beside the point at the sides, above it at the top and below it at the bottom.
      const from = direction.y * (radius + GAP) - high * (1 - direction.y) / 2
      top = Math.min(top, from)
      bottom = Math.max(bottom, from + high)
      const left = middle ? x - wide / 2 : direction.x > 0 ? x : x - wide
      return { lines, x, y: from + 11, anchor: middle ? 'middle' : direction.x > 0 ? 'start' : 'end', left, right: left + wide, top: from, bottom: from + high }
    })
    const clear = placed.every((name, i) => placed.every((other, j) => j <= i || !overlap(name, other)))
    return { placed, perfect, fits, clear, inside: bottom - top <= height - 4, middle: (top + bottom) / 2 }
  }
  function finish(radius: number, { placed, middle }: ReturnType<typeof tryRadius>, names = placed): RadarLayout {
    const cy = height / 2 - middle
    return { cx, cy, radius, names: names.map(name => ({ ...name, y: name.y + cy, top: name.top + cy, bottom: name.bottom + cy })) }
  }

  if (count === 0) return { cx, cy: height / 2, radius: Math.max(0, size / 2 - 4), names: [] }
  const passes = [
    { lines: 3, least: 0, whole: true, cut: false, from: 0.5, to: 0.26 },
    { lines: 3, least: 64, whole: false, cut: false, from: 0.5, to: 0.2 },
    { lines: 2, least: 52, whole: false, cut: true, from: 0.34, to: 0.16 },
    { lines: 1, least: 36, whole: false, cut: true, from: 0.34, to: 0.16 },
  ]
  for (const pass of passes) {
    for (let radius = size * pass.from; radius >= size * pass.to; radius -= 2) {
      const result = tryRadius(radius, pass.lines, pass.least)
      if (result.inside && result.clear && (!pass.whole || result.perfect) && (pass.cut || result.fits)) return finish(radius, result)
    }
  }
  // Far too many names: show the ones that don't touch the one before.
  const radius = size * 0.3
  const result = tryRadius(radius, 1, 0)
  const shown: RadarName[] = []
  for (const name of result.placed) shown.push(shown.some(other => overlap(name, other)) ? { ...name, lines: [] } : name)
  return finish(radius, result, shown)
}

/** Rings from 0 to exactly `max`, about `count` of them, in steps that read well. */
export function ringsTo(max: number, count: number): number[] {
  const reads = (parts: number) => {
    const step = max / parts
    const digits = Number((step / 10 ** Math.floor(Math.log10(step))).toPrecision(6))
    return Number.isInteger(digits) || digits === 1.5 || digits === 2.5
  }
  const wanted = Math.max(1, Math.round(count))
  const parts = Array.from({ length: 10 }, (_, i) => i + 1).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || b - a).find(reads) ?? wanted
  return Array.from({ length: parts + 1 }, (_, i) => Number((max * i / parts).toPrecision(12)))
}

/**
 * The outline of a shape around the centre and the area inside it. A point that
 * is NaN leaves a gap in both; nothing is drawn across it.
 */
export function radarShape(points: ChartPoint[], cx: number, cy: number): { line: string, area: string } {
  const gap = points.findIndex(point => !Number.isFinite(point.y))
  if (gap < 0) {
    const line = points.length > 0 ? `${linePath(points, 'straight')}Z` : ''
    return { line, area: line }
  }
  // Start right after a gap, so no part is split where the list begins.
  const ordered = [...points.slice(gap + 1), ...points.slice(0, gap + 1)]
  let area = ''
  let run: ChartPoint[] = []
  for (const point of ordered) {
    if (Number.isFinite(point.y)) {
      run.push(point)
      continue
    }
    if (run.length > 1) area += `${linePath([{ x: cx, y: cy }, ...run], 'straight')}Z`
    run = []
  }
  return { line: linePath(ordered, 'straight'), area }
}
