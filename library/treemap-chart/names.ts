// Which text fits in a shape, and how large. No Vue and no browser.
import { boxOf, contains, isCircle, measure } from './polygon'
import type { Point, Shape } from './polygon'

export interface Name { lines: string[], size: number, width: number, height: number }

const SIZES = [28, 24, 20, 17, 15, 13, 12]
const LINE = 1.22

/** The place of the text block: in the corner of a square, in the middle of everything else. */
export function placeName({ width, height, size }: Pick<Name, 'width' | 'height' | 'size'>, shape: Shape, inCorner: boolean): Point {
  if (inCorner) {
    const box = boxOf(shape)
    return { x: box.x + spaceAround(size), y: box.y + spaceAround(size) }
  }
  const { centre } = measure(shape)
  return { x: centre.x - width / 2, y: centre.y - height / 2 }
}
const spaceAround = (size: number) => 4 + size * 0.42

export function nameFits(name: Pick<Name, 'width' | 'height' | 'size'>, shape: Shape, inCorner: boolean): boolean {
  const { x, y } = placeName(name, shape, inCorner)
  const space = inCorner ? 5 : isCircle(shape) ? 5 : 6
  return [[x, y], [x + name.width, y], [x, y + name.height], [x + name.width, y + name.height]].every(([px, py]) => contains(shape, { x: px!, y: py! }, space))
}

/** As large as it fits, with its value if there is room. Long names go on two lines. */
export function fitName(name: string, value: string, shape: Shape, inCorner: boolean, widthOf: (text: string) => number): Name | null {
  const { area } = measure(shape)
  const most = Math.max(12, Math.sqrt(area) / 6.5)
  const words = name.split(' ')
  const split = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
    .sort((a, b) => Math.max(...a.map(widthOf)) - Math.max(...b.map(widthOf)))[0]
  const whole = [[name, value], ...(split ? [[...split, value]] : [])]
  const sizes = SIZES.filter(size => size <= most)
  const attempts = [
    ...sizes.flatMap(size => whole.map(lines => ({ size, lines }))),
    ...sizes.filter(size => size <= 15).flatMap(size => whole.map(lines => ({ size, lines: lines.slice(0, -1) }))),
  ]
  for (const { size, lines } of attempts) {
    const text = { lines, size, width: Math.max(...lines.map(widthOf)) * size, height: lines.length * LINE * size }
    if (nameFits(text, shape, inCorner)) return text
  }
  return null
}
export const LINE_HEIGHT = LINE
