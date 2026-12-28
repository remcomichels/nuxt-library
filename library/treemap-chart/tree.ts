// From the tree in `data` to a list of parts. No Vue and no browser.

export interface TreemapPart {
  label: string
  /** Without it, a part is as big as its children together. */
  value?: number | null
  children?: TreemapPart[]
  color?: string
}

export interface Part {
  /** The labels from the top to here, so a part is recognised in new data. */
  id: string
  label: string
  path: string[]
  /** NaN when it is missing. */
  value: number
  depth: number
  parent: Part | null
  children: Part[]
  /** Which part of the first level this belongs to. -1 is the whole. */
  branch: number
  color?: string
  /** How much white is mixed into the colour, 0 to 1. It tells sisters apart. */
  tint: number
  /** What the children leave over when the value of their parent is larger. It stays empty. */
  isRest: boolean
}

const BETWEEN = '\u0001'
export const isInside = (part: Part, other: Part): boolean => part.id === other.id || part.id.startsWith(other.id + BETWEEN)
export const idAbove = (id: string): string => id.slice(0, Math.max(0, id.lastIndexOf(BETWEEN)))
/** An area can't show less than nothing. */
export const size = (part: Part): number => part.value > 0 ? part.value : 0
export const hasInside = (part: Part): boolean => part.children.some(child => !child.isRest && size(child) > 0)

/** All parts in one list, every parent before its children. */
export function listParts(data?: TreemapPart | null): Part[] {
  const parts: Part[] = []

  function visit(source: TreemapPart, parent: Part | null, id: string, place: number, sisters: number): Part {
    const label = String(source.label ?? '')
    const own = typeof source.value === 'number' && Number.isFinite(source.value) ? source.value : Number.NaN
    const part: Part = {
      id, label, parent, value: own, children: [], isRest: false,
      path: parent ? [...parent.path, label] : [label],
      depth: parent ? parent.depth + 1 : 0,
      branch: !parent ? -1 : parent.parent ? parent.branch : place,
      color: source.color || parent?.color,
      tint: !parent?.parent || source.color ? 0 : parent.tint * 0.5 + 0.38 * place / Math.max(3, sisters - 1),
    }
    parts.push(part)
    const children = source.children ?? []
    if (children.length === 0) return part
    const seen = new Map<string, number>()
    part.children = children.map((child, i) => {
      const name = String(child.label ?? '')
      const times = seen.get(name) ?? 0
      seen.set(name, times + 1)
      return visit(child, part, `${id}${BETWEEN}${name}${times > 0 ? `\u0002${times}` : ''}`, i, children.length)
    })
    const sum = part.children.reduce((total, child) => total + size(child), 0)
    // Rounding errors in the sum are no rest.
    if (!(own > sum * 1.000001)) part.value = sum
    else if (sum > 0) part.children.push({ ...part, id: `${id}${BETWEEN}\u0003`, label: '', value: own - sum, depth: part.depth + 1, parent: part, children: [], isRest: true })
    return part
  }

  visit(data ?? { label: '' }, null, '', 0, 1)
  return parts
}

/** Sizes that can be added up safely, however large they are. */
export function safeSizes(parts: Part[]): number[] {
  const most = Math.max(...parts.map(size))
  return parts.map(part => size(part) === most ? 1 : size(part) / most)
}
