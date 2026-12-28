<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, useTemplateRef, watch } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { easeOut, formatNumber } from '../_shared/chart'
import { CHART_COLORS, chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'
import { fitName, LINE_HEIGHT, nameFits, placeName } from './names'
import { boxOf, contains, distance, isCircle, measure, scale, shapePath, thickness, within } from './polygon'
import type { Point, Shape } from './polygon'
import { buildScene, sceneAt, startGlide } from './scene'
import type { Glide, Place } from './scene'
import { hasInside, idAbove, isInside, listParts, size } from './tree'
import type { Part, TreemapPart } from './tree'

const props = withDefaults(defineProps<{
  /** The whole, with its parts in it: { label, children: [{ label, value } or { label, children }] }. */
  data: TreemapPart
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  /** squares: rectangles. cells: shapes with straight sides, like cells under a microscope. bubbles: circles in circles. */
  layout?: 'squares' | 'cells' | 'bubbles'
  /** How many levels you see at once. */
  levels?: number
  /** branch: each part of the first level has its own colour. value: the larger, the stronger. */
  colorBy?: 'branch' | 'value'
  /** Lets visitors open a part, with a path above the chart to go back. */
  zoom?: boolean
  /** Space between the parts, in pixels. */
  gap?: number
  radius?: number
  labels?: boolean
  /** Only lines, without colour inside. */
  outline?: boolean
  legend?: boolean
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  height: 420, layout: 'squares', levels: 2, colorBy: 'branch', zoom: false, gap: 3, radius: 6,
  labels: true, outline: false, legend: true, loading: false, duration: 1.8, start: 85, format: undefined,
})

const clip = useId()
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
const path = useTemplateRef<HTMLElement>('path')
const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'

const parts = computed(() => listParts(props.data))
const byId = computed(() => new Map(parts.value.map(part => [part.id, part])))
// Where you are. When new data no longer has that part, the closest one above it.
const wanted = ref('')
const view = computed(() => {
  let id = props.zoom ? wanted.value : ''
  while (id && !(byId.value.get(id) && hasInside(byId.value.get(id)!))) id = idAbove(id)
  return byId.value.get(id)!
})
const crumbs = computed(() => {
  const list: Part[] = []
  for (let part: Part | null = view.value; part; part = part.parent) list.unshift(part)
  return list
})

// How large every part was when it was first here. Squares keep that order, so they don't jump over each other.
const ranks = new Map<string, number>()
// Zooming and new data are the same thing: every part glides to its new place.
const scene = computed(() => {
  for (const part of parts.value) if (!ranks.has(part.id)) ranks.set(part.id, size(part))
  return buildScene({
    ranks, view: view.value, levels: Math.max(1, Math.floor(props.levels) || 1), layout: props.layout,
    width: width.value, height: props.height, gap: Math.max(0, props.gap || 0),
  })
})
const round = ref(0)
const clock = useSmooth(() => [round.value], () => 0.85)
const glide = shallowRef<{ glide: Glide, start: number } | null>(null)
const passed = computed(() => !glide.value || round.value === glide.value.start ? 1 : (clock.value[0]! - glide.value.start) / (round.value - glide.value.start))
const now = computed(() => glide.value && passed.value < 1 ? sceneAt(glide.value.glide, passed.value) : scene.value)
watch(scene, (next, before) => {
  if (next.key === before.key && next.view.id === before.view.id) {
    // The same picture with new objects behind it.
    if (glide.value && passed.value < 1) glide.value = { ...glide.value, glide: { ...glide.value.glide, to: next } }
    return
  }
  // A new size is there at once.
  if (next.size !== before.size) {
    glide.value = null
    return
  }
  const from = glide.value && passed.value < 1 ? sceneAt(glide.value.glide, passed.value) : before
  glide.value = { glide: startGlide(from, next), start: clock.value[0]! }
  round.value++
}, { flush: 'sync' })
const isGliding = computed(() => passed.value < 1)

/** What you can point at and walk through. Bubbles also show the groups themselves. */
const visible = computed(() => [...scene.value.places.values()].filter(place => place.alpha > 0).map(place => place.part))
const current = computed(() => active.value === null ? null : visible.value[active.value] ?? null)
/** The part of the first visible level that this one is in. */
function branchOf(part: Part): Part {
  let above = part
  while (above.parent && above.depth > view.value.depth + 1) above = above.parent
  return above
}
/** What a click on `part` opens. */
function opens(part: Part | null): Part | null {
  if (!props.zoom || !part) return null
  const branch = branchOf(part)
  return branch !== view.value && hasInside(branch) ? branch : null
}

// Guessed on the server, measured in the browser once the font is there. In widths per pixel of font size.
const widthOf = shallowRef((text: string) => text.length * 0.6)
let isGone = false
onMounted(async () => {
  await document.fonts?.ready
  const element = path.value?.parentElement
  const context = document.createElement('canvas').getContext('2d')
  if (isGone || !element || !context) return
  context.font = `600 100px ${getComputedStyle(element).fontFamily}`
  const known = new Map<string, number>()
  widthOf.value = (text) => {
    if (!known.has(text)) known.set(text, context.measureText(text).width / 100)
    return known.get(text)!
  }
})
onBeforeUnmount(() => { isGone = true })

/** Room for the line itself, which is drawn half outside its shape. */
const lineSpace = computed(() => props.outline ? 0.75 : 0)

/** The shapes with space around them, inside their group. `insetOf` can make that space larger for a moment. */
function drawAll(places: Map<string, Place>, insetOf = (place: Place) => place.inset): Map<string, Shape> {
  const drawn = new Map<string, Shape>()
  for (const [id, place] of places) {
    const { shape, part } = place
    if (isCircle(shape)) {
      drawn.set(id, { ...shape, r: Math.max(place.isTile ? 1 : 0, shape.r - lineSpace.value) })
      continue
    }
    const group = part.parent && drawn.get(part.parent.id)
    // Slivers keep half of their size, or nobody would know they are there.
    let left: Point[] = within(shape, shape, Math.min(insetOf(place) + lineSpace.value, thickness(shape) / 2))
    if (group && !isCircle(group) && part.parent?.id !== view.value.id) left = within(left, group)
    drawn.set(id, left)
  }
  return drawn
}

const names = computed(() => {
  const list = new Map<string, NonNullable<ReturnType<typeof fitName>>>()
  if (!props.labels) return list
  const drawn = drawAll(scene.value.places)
  for (const [id, { isTile, part }] of scene.value.places) {
    const more = props.zoom && hasInside(part) ? ' ›' : ''
    const name = isTile && part.label && fitName(part.label + more, show(part.value), drawn.get(id)!, props.layout === 'squares', widthOf.value)
    if (name) list.set(id, name)
  }
  return list
})

function colorOf(part: Part, strength: number): string {
  if (props.colorBy === 'value') return `color-mix(in oklab, var(--high) ${Math.round(strength * 1000) / 10}%, var(--low))`
  const color = chartColor(Math.max(0, part.branch), part.color)
  const tint = Math.round(Math.min(0.42, part.tint) * 100)
  return tint > 0 ? `color-mix(in oklab, ${color} ${100 - tint}%, #fff)` : color
}

function nearness(part: Part): string {
  if (current.value) {
    if (isInside(part, current.value) || isInside(current.value, part)) return ''
    return branchOf(part) === branchOf(current.value) && scene.value.places.get(branchOf(part).id)?.isTile === false ? 'is-near' : 'is-dimmed'
  }
  return focused.value !== null && view.value.depth === 0 && part.branch !== focused.value ? 'is-dimmed' : ''
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))
/**
 * The entrance. Branches grow one after another. When one is there, it breaks
 * open: its parts come loose one by one.
 */
const entrance = computed(() => {
  if (progress.value >= 1) return null
  const branches = view.value.children.filter(part => size(part) > 0 && !part.isRest)
  const order = new Map(branches.map((part, i) => [part.id, i]))
  const step = branches.length > 1 ? 0.5 / (branches.length - 1) : 0
  return (part: Part) => {
    const branch = branchOf(part)
    const time = clamp((progress.value - (order.get(branch.id) ?? 0) * step) / (branches.length > 1 ? 0.5 : 1))
    const sisters = part === branch ? 1 : part.parent!.children.length
    const wait = part === branch ? 0 : part.parent!.children.indexOf(part) / Math.max(1, sisters - 1)
    return { grow: easeOut(time / 0.55), open: clamp((time - 0.4 - wait * 0.2) / 0.4), wait: clamp((time - 0.5) / 0.5) }
  }
})

const shapes = computed(() => {
  const { places } = now.value
  const enter = entrance.value
  const drawn = drawAll(places, enter
    ? ({ part, inset }) => part.depth - view.value.depth > 1 ? inset + 7 * (1 - easeOut(enter(part).open)) : inset
    : undefined)
  return [...places.values()].flatMap((place) => {
    const { part, isTile } = place
    if (part.isRest) return []
    let shape = drawn.get(part.id)!
    let { alpha } = place
    let ink = 1
    if (enter) {
      const { grow, open, wait } = enter(part)
      const branch = branchOf(part)
      const isBranch = part === branch
      const centre = measure(places.get(branch.id)!.shape).centre
      if (part === view.value && !isTile) alpha = 0
      else if (props.layout === 'bubbles') {
        shape = scale(isBranch ? shape : scale(shape, easeOut(open), measure(shape).centre), grow, centre)
      } else {
        shape = scale(shape, grow, centre)
        if (!isTile && isBranch) alpha = 1 - easeOut(wait)
        else if (!isBranch) alpha *= easeOut(open * 2)
      }
      ink = isBranch ? clamp(grow * 5 - 4) : clamp(open * 3 - 2)
    }
    if (alpha <= 0) return []
    const d = shapePath(shape, Math.max(0, props.radius || 0))
    if (!d) return []
    const name = names.value.get(part.id)
    let text = null
    if (name && isTile) {
      const inCorner = props.layout === 'squares'
      const value = part.value === place.value || !Number.isInteger(part.value) ? place.value : Math.round(place.value)
      const at = placeName(name, shape, inCorner)
      const x = inCorner ? at.x : at.x + name.width / 2
      const last = name.lines.length - 1
      const hasValue = name.lines[last] === show(part.value) && last > 0
      text = {
        name, ink, shown: (!isGliding.value && !enter) || nameFits(name, shape, inCorner),
        lines: name.lines.map((line, i) => ({
          text: hasValue && i === last && Number.isFinite(value) ? show(value) : line, isValue: hasValue && i === last,
          x: x.toFixed(2), y: (at.y + (i * LINE_HEIGHT + 0.95) * name.size).toFixed(2),
        })),
      }
    }
    return [{ part, d, text, isTile, alpha: Math.round(alpha * 1000) / 1000, color: colorOf(part, place.strength), nearness: nearness(part) }]
  })
})

function share(value: number, of: number): string {
  if (!(value >= 0) || !(of > 0) || !Number.isFinite(of)) return '–'
  const percent = value / of * 100
  return percent > 0 && percent < 0.1 ? '<0.1%' : `${Math.round(percent * 10) / 10}%`
}

function locate(x: number, y: number): number | null {
  let found: number | null = null
  let closest = 9
  for (const [i, part] of visible.value.entries()) {
    const shape = now.value.places.get(part.id)?.shape
    if (!shape) continue
    // Small parts can be pointed at from a few pixels away.
    const away = distance(measure(shape).centre, { x, y })
    if (thickness(shape) < 5 && away < closest) [found, closest] = [i, away]
    // The last one is the deepest one.
    else if (closest === 9 && contains(shape, { x, y })) found = i
  }
  return found
}

const spoken = ref('')
/** Goes to `part`. With the keyboard, `next` is the part to go on from. */
async function open(part: Part, next?: (list: Part[]) => number): Promise<void> {
  if (part === view.value) return
  const wasInPath = path.value?.contains(document.activeElement)
  wanted.value = part.id
  const index = next ? next(visible.value) : -1
  active.value = index >= 0 ? index : null
  spoken.value = `${part.label}, ${show(part.value)}`
  await nextTick()
  // The button that had the focus may be gone.
  if (wasInPath && !path.value?.contains(document.activeElement)) path.value?.querySelector<HTMLElement>('li:last-child button')?.focus()
}

function onClick(event: MouseEvent): void {
  const box = (event.target as Element).closest('.plot')?.getBoundingClientRect()
  if (!box?.width) return
  const index = locate((event.clientX - box.left) * width.value / box.width, (event.clientY - box.top) * props.height / box.height)
  const part = opens(index === null ? null : visible.value[index]!)
  if (part) open(part)
}

function onKey(event: KeyboardEvent): void {
  if (!props.zoom || event.ctrlKey || event.metaKey || event.altKey) return
  const inPath = path.value?.contains(event.target as Node)
  if (event.key === 'Escape' && view.value.parent) {
    event.preventDefault()
    event.stopPropagation() // a pop-up around the chart stays open
    const left = view.value
    open(left.parent!, inPath ? undefined : list => list.findIndex(part => isInside(part, left)))
  } else if ((event.key === 'Enter' || event.key === ' ') && !inPath && current.value) {
    event.preventDefault()
    const part = opens(current.value)
    if (part) open(part, () => 0)
  }
}

const tip = computed(() => {
  const part = current.value
  const place = part && now.value.places.get(part.id)
  if (!part || !place) return null
  const above = part.path.slice(view.value.depth + 1, -1)
  const box = boxOf(place.shape)
  const half = width.value / 2
  return {
    // Next to the part, so its name stays readable. The frame turns the tooltip around at half the width.
    x: box.x + box.width / 2 > half ? Math.max(box.x, half + 0.1) : Math.min(box.x + box.width, half),
    y: Math.min(props.height, Math.max(0, box.y + box.height / 2)),
    title: above.length > 0 ? above.join(' / ') : undefined,
    rows: [
      { label: part.label, value: show(part.value), color: colorOf(part, scene.value.places.get(part.id)!.strength) },
      ...(part === view.value ? [] : [{ label: `of ${view.value.label || 'the total'}`, value: share(part.value, view.value.value) }]),
    ],
  }
})
const table = computed(() => ({
  columns: ['Part', 'Value', 'Share'],
  rows: parts.value.filter(part => !part.isRest).map(part => [part.parent ? part.path.slice(1).join(' / ') : part.label, show(part.value), share(part.value, parts.value[0]!.value)]),
}))
const legendItems = computed(() => {
  const first = parts.value.filter(part => part.depth === 1 && !part.isRest)
  return props.legend && props.colorBy === 'branch' && first.length > 1 && first.length <= CHART_COLORS.length ? first.map(part => ({ label: part.label, color: colorOf(part, 1) })) : []
})
/** From the smallest to the largest number, when the colour shows the value. */
const key = computed(() => {
  const values = props.legend && props.colorBy === 'value' ? [...scene.value.places.values()].filter(place => place.isTile).map(place => place.value) : []
  return values.length > 1 ? { low: show(Math.min(...values)), high: show(Math.max(...values)) } : null
})
</script>

<template>
  <div class="remco-treemap-chart" :class="{ 'is-outline': outline }" @keydown="onKey">
    <nav v-show="zoom" ref="path" class="path" aria-label="Path">
      <ol>
        <li v-for="part in crumbs" :key="part.id">
          <button type="button" :aria-current="part === view ? 'location' : undefined" @click="open(part)">{{ part.label || 'Start' }}</button>
        </li>
      </ol>
      <span class="total">{{ show(view.value) }}</span>
    </nav>
    <div v-if="key && !loading" class="key" aria-hidden="true"><span>{{ key.low }}</span><span class="ramp" /><span>{{ key.high }}</span></div>
    <ChartFrame
      v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
      :class="{ 'can-open': opens(current) }" :label :height :table :tip :locate :count="visible.length"
      :duration :start :loading :placeholder="layout === 'bubbles' ? 'circle' : 'bars'" :legend="legendItems" @click="onClick"
    >
      <defs><clipPath :id="clip"><rect :width :height /></clipPath></defs>
      <rect v-if="visible.length === 0 && !isGliding" class="empty" :width :height :rx="radius" />
      <g :clip-path="isGliding ? `url(#${clip})` : undefined">
        <g
          v-for="shape in shapes" :key="shape.part.id" class="part" :class="[shape.nearness, { 'is-tile': shape.isTile, 'is-active': shape.part === current }]"
          :style="{ '--part': shape.color }"
        >
          <path class="shape" :d="shape.d" :opacity="shape.alpha < 1 ? (outline && !shape.isTile ? Math.min(1, shape.alpha * 3) : shape.alpha) : undefined" />
          <g v-if="shape.text" :opacity="shape.text.ink * shape.alpha">
            <text class="label" :class="{ 'is-away': !shape.text.shown }" :style="{ fontSize: `${shape.text.name.size}px` }">
              <tspan v-for="(line, i) in shape.text.lines" :key="i" :class="{ number: line.isValue }" :x="line.x" :y="line.y" :text-anchor="layout === 'squares' ? undefined : 'middle'">{{ line.text }}</tspan>
            </text>
          </g>
        </g>
      </g>
    </ChartFrame>
    <p class="spoken" aria-live="polite">{{ spoken }}</p>
  </div>
</template>

<style scoped>
.remco-treemap-chart {
  --high: var(--remco-treemap-chart-high, var(--remco-chart-1, #338ced));
  --low: var(--remco-treemap-chart-low, color-mix(in oklab, var(--high) 22%, var(--remco-chart-surface, Canvas)));

  position: relative;
  width: 100%;
  min-width: 0;
  color: var(--remco-chart-ink, currentcolor);
}

.can-open {
  cursor: pointer;
}

.part {
  transition: opacity 0.35s ease;
}

.is-near {
  opacity: 0.88;
}

.is-dimmed {
  opacity: 0.68;
}

.shape {
  fill: var(--part);
}

.is-outline .shape {
  stroke: var(--part);
  stroke-width: 1.5;
  fill-opacity: 0;
  transition: fill-opacity 0.35s ease;
}

.is-outline .is-active .shape {
  fill-opacity: 0.18;
}

.empty {
  fill: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
}

.label {
  fill: #111;
  font-weight: 600;
  letter-spacing: -0.01em;
  pointer-events: none;
  transition: opacity 0.35s ease;
}

/* Near-black on light parts, white on dark ones. */
@supports (color: oklch(from red l c h)) {
  .label {
    fill: oklch(from var(--part) clamp(0.17, (0.57 - l) * 1000, 1) 0 0);
  }
}

.is-outline .label {
  fill: currentcolor;
}

.number {
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.is-away {
  opacity: 0;
}

.path {
  display: flex;
  gap: 4px 16px;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 13px;
  line-height: 1.4;
}

.path ol {
  display: flex;
  flex-wrap: wrap;
  min-width: 0;
  margin: 0 0 0 -8px;
  padding: 0;
  list-style: none;
}

.path li {
  display: flex;
  align-items: center;
  min-width: 0;
  margin: 0;
  padding: 0;
}

.path li + li::before {
  content: '/' / '';
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
}

.path button {
  min-width: 0;
  padding: 5px 8px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font: inherit;
  overflow-wrap: anywhere;
  cursor: pointer;
  transition: color 0.2s ease;
}

.path button:hover,
.path button[aria-current] {
  color: inherit;
}

.path button[aria-current] {
  cursor: default;
}

.path button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: -2px;
}

.total {
  flex: none;
  font-variant-numeric: tabular-nums;
}

.key {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 16px;
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
}

.ramp {
  width: 120px;
  height: 8px;
  border-radius: 3px;
  background: linear-gradient(in oklab to right, var(--low), var(--high));
}

/* Only for screen readers. */
.spoken {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .part,
  .label,
  .shape {
    transition: none;
  }
}
</style>
