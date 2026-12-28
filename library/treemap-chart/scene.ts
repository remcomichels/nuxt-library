// Where every part is, and how one arrangement glides into the next. No Vue and no browser.
import { bubbles } from './bubbles'
import type { Bubble, PlacedBubble } from './bubbles'
import { cells, drawCells, weightOfNothing } from './cells'
import type { Site } from './cells'
import { boxOf, boxPolygon, isCircle, measure, mixCorners, morph, moveWith, scale } from './polygon'
import type { Point, Shape } from './polygon'
import { squares } from './squares'
import { hasInside, safeSizes, size } from './tree'
import type { Part } from './tree'

export type Layout = 'squares' | 'cells' | 'bubbles'

export interface Place {
  part: Part
  shape: Shape
  /** Without visible children. Only tiles have a full colour and a name. */
  isTile: boolean
  alpha: number
  /** Space on the inside, in pixels. Half the gap, and more around a group. */
  inset: number
  value: number
  /** From the smallest tile (0) to the largest (1). */
  strength: number
  site?: Site
  /** Made from the same part in the other scene, so its corners belong together. */
  isInvented?: boolean
}
export interface Scene {
  view: Part
  size: string
  /** Two scenes with the same key look the same. */
  key: string
  places: Map<string, Place>
}

export function buildScene({ view, levels, layout, width, height, gap, ranks }: { view: Part, levels: number, layout: Layout, width: number, height: number, gap: number, ranks?: Map<string, number> }): Scene {
  const places = new Map<string, Place>()
  const isTile = (part: Part) => part.depth - view.depth >= levels || !hasInside(part)
  const deepest = (part: Part): number => isTile(part) ? part.depth - view.depth : Math.max(...inside(part).map(deepest))
  const inside = (part: Part) => part.children.filter(child => size(child) > 0)
  const add = (part: Part, shape: Shape, inset: number, site?: Site) => {
    const tile = isTile(part)
    const alpha = part.isRest ? 0 : tile ? 1 : part !== view && layout === 'bubbles' ? 0.16 : 0
    places.set(part.id, { part, shape, isTile: tile && !part.isRest, alpha, inset, value: size(part), strength: 1, site })
  }

  if (size(view) > 0) {
    const depth = Math.max(1, deepest(view))
    const insetOf = (part: Part) => gap / 2 * Math.max(1, depth - (part.depth - view.depth) + 1)
    // A bit larger than the chart, so the outer tiles end exactly at its edge.
    const edge = layout === 'bubbles' ? -1 : gap / 2 * depth
    const box = { x: -edge, y: -edge, width: Math.max(1, width + edge * 2), height: Math.max(1, height + edge * 2) }
    if (layout === 'bubbles') {
      const centre = { x: width / 2, y: height / 2 }
      const bubbleOf = (part: Part, share: number): Bubble => {
        const list = isTile(part) ? [] : inside(part).filter(child => !child.isRest)
        const sizes = safeSizes(list)
        const sum = sizes.reduce((total, one) => total + one, 0)
        return { size: share, inside: list.map((child, i) => bubbleOf(child, share * sizes[i]! / sum)) }
      }
      const root = bubbleOf(view, 1)
      const placeAll = (part: Part, placed: PlacedBubble[]) => inside(part).filter(child => !child.isRest).forEach((child, i) => {
        add(child, { x: placed[i]!.x, y: placed[i]!.y, r: placed[i]!.r }, 0)
        if (!isTile(child)) placeAll(child, placed[i]!.inside)
      })
      if (isTile(view)) add(view, { ...centre, r: Math.max(1, Math.min(width, height) / 2 - 1) }, 0)
      else {
        // The part you are in is a circle around everything. You don't see it.
        add(view, { ...centre, r: Math.sqrt(width * width + height * height) / 2 }, 0)
        placeAll(view, bubbles(root.inside, box, Math.max(2, gap)))
      }
    } else {
      const fill = (part: Part, shape: Point[]) => {
        if (isTile(part)) return
        const list = inside(part)
        const sizes = safeSizes(list)
        const result = layout === 'squares' ? squares(sizes, boxOf(shape), ranks && list.map(child => ranks.get(child.id) ?? size(child))).map(boxPolygon) : cells(sizes, shape)
        const [shapes, sites] = Array.isArray(result) ? [result, []] : [result.cells, result.sites]
        list.forEach((child, i) => {
          add(child, shapes[i]!, insetOf(child), sites[i])
          fill(child, shapes[i]!)
        })
      }
      add(view, boxPolygon(box), isTile(view) ? gap / 2 : 0)
      fill(view, boxPolygon(box))
    }
  }

  const tiles = [...places.values()].filter(place => place.isTile)
  const [low, high] = [Math.min(...tiles.map(tile => tile.value)), Math.max(...tiles.map(tile => tile.value))]
  for (const place of places.values()) {
    const known = place.value >= high ? 1 : (place.value - low) / (high - low)
    place.strength = Number.isFinite(known) ? known : 0
  }
  const key = [...places].map(([id, { shape, alpha, value }]) => `${id}|${alpha}|${value}|${JSON.stringify(shape)}`).join('\n')
  return { view, places, key, size: `${width} ${height}` }
}

/** Everything that is needed to draw any moment between two scenes. */
export interface Glide {
  to: Scene
  pairs: Array<[Place, Place]>
  /** Cells that share an outline: their lines move together, so they never overlap. */
  families: Map<string, string[]>
}

export function startGlide(from: Scene, to: Scene): Glide {
  const families = new Map<string, string[]>()
  const sitesIn = (scene: Scene, id: string) => [...scene.places.values()].filter(place => place.site && place.part.parent?.id === id)
  for (const [id, { isTile }] of to.places) {
    if (isTile || !from.places.has(id)) continue
    const [before, after] = [sitesIn(from, id), sitesIn(to, id)]
    if (before.length > 0 && after.length > 0) families.set(id, [...new Set([...before, ...after].map(place => place.part.id))])
  }

  /** What a part of `here` looks like in `there`, where it isn't. */
  function invent(place: Place, here: Scene, there: Scene): Place {
    const { part, shape } = place
    const hidden = { ...place, alpha: 0, isInvented: true }
    const parent = part.parent?.id ?? ''
    if (place.site && families.has(parent)) {
      return { ...hidden, site: { ...place.site, weight: weightOfNothing(place.site, sitesIn(there, parent).map(other => other.site!)) } }
    }
    // Inside a part that was closed there: it comes out of that part.
    for (let above = part.parent; above; above = above.parent) {
      const known = there.places.get(above.id)
      if (!known) continue
      const now = here.places.get(above.id)
      if (now && !known.isTile) break
      return { ...hidden, shape: moveWith(shape, boxOf((now ?? here.places.get(here.view.id)!).shape), boxOf(known.shape)) }
    }
    // Next to the part you zoom into: it moves out of view, as if a camera comes closer.
    if (here.view.id !== there.view.id) {
      for (let above: Part | null = there.view; above; above = above.parent) {
        const now = here.places.get(above.id)
        const known = there.places.get(above.id) ?? there.places.get(there.view.id)
        if (now && known) return { ...hidden, shape: moveWith(shape, boxOf(now.shape), boxOf(known.shape)) }
      }
    }
    return { ...hidden, shape: scale(shape, 0, measure(shape).centre) }
  }

  const leaving = [...from.places.values()].filter(place => !to.places.has(place.part.id))
  return {
    to, families,
    pairs: [
      ...leaving.map((place): [Place, Place] => [place, invent(place, from, to)]),
      ...[...to.places.values()].map((place): [Place, Place] => [from.places.get(place.part.id) ?? invent(place, to, from), place]),
    ],
  }
}

/** The scene at `t`, from 0 to 1. Can be the start of the next glide. */
export function sceneAt({ to, pairs, families }: Glide, t: number): Scene {
  if (t >= 1) return to
  const mix = (a: number, b: number) => a + (b - a) * t
  const places = new Map<string, Place>()
  for (const [a, b] of pairs) {
    const inFamily = a.site && b.site && families.has(b.part.parent?.id ?? '')
    places.set(b.part.id, {
      ...b, isInvented: false,
      shape: inFamily ? [] : a.isInvented || b.isInvented ? mixCorners(a.shape, b.shape, t) : morph(a.shape, b.shape, t),
      alpha: mix(a.alpha, b.alpha), inset: mix(a.inset, b.inset), value: mix(a.value, b.value), strength: mix(a.strength, b.strength),
      site: inFamily ? { x: mix(a.site!.x, b.site!.x), y: mix(a.site!.y, b.site!.y), weight: mix(a.site!.weight, b.site!.weight) } : undefined,
    })
  }
  // In the order of `to`: the outline of a family is known before its cells.
  for (const [id, family] of families) {
    const outline = places.get(id)?.shape
    if (!outline || isCircle(outline)) continue
    const drawn = drawCells(family.map(child => places.get(child)!.site!), outline)
    family.forEach((child, i) => { places.get(child)!.shape = drawn[i]!.map(({ x, y }) => ({ x, y })) })
  }
  return { ...to, places }
}
