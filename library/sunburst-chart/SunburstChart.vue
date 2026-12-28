<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { enter, formatCompact, formatNumber, labelWidth, onCircle } from '../_shared/chart'
import { CHART_COLORS, chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'
import { countRings, idAbove, isInside, listParts, mix, partPath, placeParts, textFits, WAYS, withNewParts } from './rings'
import type { Part, Place, SunburstPart, Way } from './rings'

const props = withDefaults(defineProps<{
  /** The middle, with its children around it: { label, children: [{ label, value } or { label, children }] }. */
  data: SunburstPart
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  /** How many rings you see at once. */
  rings?: number
  /** The size of the middle, in % of the chart. */
  hole?: number
  /** How much each deeper ring moves towards the text colour, in %. */
  shade?: number
  labels?: boolean
  legend?: boolean
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), { height: 480, rings: 3, hole: 30, shade: 20, labels: true, legend: true, loading: false, duration: 1.6, start: 85, format: undefined })

const FONT = 12

const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
const path = useTemplateRef<HTMLElement>('path')

const parts = computed(() => listParts(props.data))
const byId = computed(() => new Map(parts.value.map(part => [part.id, part])))
const most = computed(() => Math.max(1, Math.floor(props.rings) || 1))
const holeSize = computed(() => Math.min(0.8, Math.max(0.1, props.hole / 100 || 0)))

// Where you are. When new data no longer has that part, the closest one above it.
const wanted = ref('')
const middle = computed(() => {
  let id = wanted.value
  while (id && !byId.value.get(id)?.hasChildren) id = idAbove(id)
  return byId.value.get(id)!
})
const crumbs = computed(() => {
  const list: Part[] = []
  for (let part: Part | null = middle.value; part; part = part.parent) list.unshift(part)
  return list
})
const ringCount = computed(() => countRings(parts.value, middle.value, most.value))

// Zooming and new data are the same thing: every part glides to its new place.
const target = computed(() => ({ parts: parts.value, middle: middle.value.id, value: middle.value.value, places: placeParts(parts.value, middle.value, most.value, holeSize.value) }))
type Target = typeof target.value
const round = ref(0)
const clock = useSmooth(() => [round.value], () => 0.8)
const glide = shallowRef({ from: target.value.places, value: target.value.value, start: 0, isZoom: false })
const passed = computed(() => round.value === glide.value.start ? 1 : (clock.value[0]! - glide.value.start) / (round.value - glide.value.start))
const placesAt = ({ places }: Target, t: number) =>
  t >= 1 ? places : new Map([...places].map(([id, place]) => [id, mix(glide.value.from.get(id) ?? place, place, t)]))
const valueAt = ({ value }: Target, t: number) => t >= 1 || Number.isNaN(value + glide.value.value) ? value : glide.value.value + (value - glide.value.value) * t
const isSame = (a: Target, b: Target) => Object.is(a.value, b.value) && a.places.size === b.places.size && [...a.places].every(([id, place]) => {
  const other = b.places.get(id)
  return other && place.from === other.from && place.to === other.to && place.inner === other.inner && place.outer === other.outer
})
watch(target, (next, before) => {
  if (isSame(next, before)) return
  const t = passed.value
  glide.value = { from: withNewParts(next.parts, placesAt(before, t), next.places), value: valueAt(before, t), start: clock.value[0]!, isZoom: next.middle !== before.middle || (t < 1 && glide.value.isZoom) }
  round.value++
}, { flush: 'sync' })

const tall = computed(() => Math.min(props.height, width.value))
const centre = computed(() => ({ x: width.value / 2, y: tall.value / 2 }))
// Six pixels are left for the lines that say "there is more in here".
const radius = computed(() => Math.max(1, tall.value / 2 - 6))
const inPixels = (place: Place): Place => ({ ...place, inner: place.inner * radius.value, outer: place.outer * radius.value })
const places = computed(() => placesAt(target.value, passed.value))
const goals = computed(() => target.value.places)
const holeRadius = computed(() => inPixels(goals.value.get(middle.value.id)!).outer)

/** What you can point at and walk through: ring by ring, clockwise. */
const visible = computed(() => parts.value
  .filter((part) => {
    const { from, to } = goals.value.get(part.id)!
    const ring = part.depth - middle.value.depth
    return ring > 0 && ring <= ringCount.value && to > from
  })
  .sort((a, b) => a.depth - b.depth))
const current = computed(() => active.value === null ? null : visible.value[active.value] ?? null)

// Guessed on the server, measured in the browser once the font is there.
const measure = shallowRef((text: string) => labelWidth([text], FONT))
let isGone = false
onMounted(async () => {
  await document.fonts?.ready
  const element = path.value
  const context = document.createElement('canvas').getContext('2d')
  if (isGone || !element || !context) return
  context.font = `500 ${FONT}px ${getComputedStyle(element).fontFamily}`
  const known = new Map<string, number>()
  measure.value = (text) => {
    if (!known.has(text)) known.set(text, context.measureText(text).width)
    return known.get(text)!
  }
})
onBeforeUnmount(() => { isGone = true })

/** Which labels fit where their part is going, and which way they read. */
const labelled = computed(() => {
  const list = new Map<string, Way>()
  for (const part of props.labels ? visible.value : []) {
    const place = inPixels(goals.value.get(part.id)!)
    const way = WAYS.find(way => textFits(place, measure.value(part.label), FONT, way))
    if (part.label && way) list.set(part.id, way)
  }
  return list
})

function textOf(part: Part, place: Place): { transform: string, shown: boolean } | null {
  const way = labelled.value.get(part.id)
  if (!way) return null
  const turn = (place.from + place.to) / 2
  const { x, y } = onCircle(centre.value.x, centre.value.y, (place.inner + place.outer) / 2, turn)
  // Never upside down.
  const angle = way === 'around' ? turn * 360 + (turn > 0.25 && turn < 0.75 ? 180 : 0) : turn * 360 + (turn < 0.5 ? -90 : 90)
  return {
    transform: `translate(${x.toFixed(2)} ${y.toFixed(2)})${way === 'level' ? '' : ` rotate(${angle.toFixed(2)})`}`,
    shown: passed.value >= 1 || textFits(place, measure.value(part.label), FONT, way),
  }
}

function colorOf(part: Part): string {
  const color = chartColor(part.branch, part.color)
  // Never all the way to the text colour, however deep it gets.
  const step = Math.min(0.9, Math.max(0, props.shade / 100 || 0))
  const share = Math.min(0.66, 1 - (1 - step) ** part.shade)
  return share > 0 ? `color-mix(in oklab, ${color} ${Math.round((1 - share) * 100)}%, currentcolor)` : color
}

function isDimmed(part: Part): boolean {
  if (part === middle.value) return false
  if (current.value) return !isInside(part, current.value) && !isInside(current.value, part)
  return focused.value !== null && part.branch !== focused.value
}

const shapes = computed(() => parts.value.flatMap((part) => {
  if (!part.parent) return []
  const place = inPixels(places.value.get(part.id)!)
  const ring = part.depth - middle.value.depth
  // The entrance: each ring grows out of the one inside it and opens like a fan.
  const open = ring > 0 ? enter(progress.value, ring - 1, ringCount.value, 0.62) : progress.value
  let [from, to] = [place.from * open, place.to * open]
  const outer = place.inner + (place.outer - 2 - place.inner) * Math.min(1, open * 1.4)
  if (!(to > from) || place.alpha <= 0) return []
  const goal = goals.value.get(part.id)!
  // A sliver is drawn a little wider than it is (3px, of which half is space), or nobody would know it is there.
  const least = 3 / (Math.PI * 2 * Math.max(1, outer))
  if (goal.to > goal.from && open > 0 && to - from < least) [from, to] = [(from + to - least) / 2, (from + to + least) / 2]
  const d = partPath(centre.value.x, centre.value.y, place.inner, outer, from, to)
  if (!d) return []
  const text = textOf(part, { ...place, from: place.from * open, to: place.to * open })
  const hasMore = ring === ringCount.value && part.hasChildren
  return [{
    part, d, text, color: colorOf(part), alpha: place.alpha, dimmed: isDimmed(part),
    more: hasMore ? partPath(centre.value.x, centre.value.y, radius.value + 2, radius.value + 4, from, to) : '',
    ink: Math.min(1, Math.max(0, open * 5 - 4)),
  }]
}))

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
function share(value: number, of: number): string {
  if (!(value >= 0) || !(of > 0) || !Number.isFinite(of)) return '–'
  const percent = value / of * 100
  return percent > 0 && percent < 0.1 ? '<0.1%' : `${Math.round(percent * 10) / 10}%`
}

/** While zooming, the name in the middle waits until the rings have made room. */
const captionInk = computed(() => glide.value.isZoom && passed.value < 1 ? Math.max(0, passed.value * 4 - 3) : enter(progress.value))

/** The name and value in the middle, as big as they fit. */
const caption = computed(() => {
  const space = holeRadius.value * 1.56
  const goal = middle.value.value
  const now = valueAt(target.value, passed.value)
  const value = passed.value < 1 && Number.isInteger(goal) ? Math.round(now) : now
  const sizeOf = (text: string) => Math.min(34, holeRadius.value * 0.44, space / Math.max(1, labelWidth([text], 1000) / 1000))
  // The size follows the final number, so it doesn't shiver while it counts.
  const isLong = !props.format && sizeOf(show(goal)) < 13
  const size = sizeOf(isLong ? formatCompact(goal) : show(goal))
  let name = middle.value.label
  if (measure.value(name) > space) {
    let end = name.length
    while (end > 0 && measure.value(`${name.slice(0, end)}…`) > space) end--
    name = `${name.slice(0, end).trimEnd()}…`
  }
  return { name, value: isLong && Number.isFinite(value) ? formatCompact(value) : show(value), size }
})

function locate(x: number, y: number): number | null {
  const [dx, dy] = [x - centre.value.x, y - centre.value.y]
  const distance = Math.hypot(dx, dy)
  const turn = (Math.atan2(dy, dx) / (Math.PI * 2) + 1.25) % 1
  let found: number | null = null
  let closest = 7
  for (const [i, part] of visible.value.entries()) {
    const { from, to, inner, outer } = inPixels(places.value.get(part.id)!)
    if (distance < inner || distance >= outer + (outer >= radius.value - 0.5 ? 6 : 0)) continue
    const around = Math.PI * 2 * distance
    // Narrow parts can be pointed at from a few pixels away.
    const off = Math.abs(turn - (from + to) / 2)
    const away = Math.min(off, 1 - off) * around
    if ((to - from) * around < 14 && away < closest) [found, closest] = [i, away]
    else if (closest === 7 && turn >= from && turn < to) found = i
  }
  return found
}

const spoken = ref('')
/** Shows `part` in the middle. With the keyboard, `next` is the part to go on from. */
async function open(part: Part, next?: (list: Part[]) => number): Promise<void> {
  if (part === middle.value) return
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
  const plot = (event.target as Element).closest('.plot')
  const box = plot?.getBoundingClientRect()
  if (!box?.width) return
  const [x, y] = [(event.clientX - box.left) * width.value / box.width, (event.clientY - box.top) * tall.value / box.height]
  if (Math.hypot(x - centre.value.x, y - centre.value.y) < holeRadius.value) {
    if (middle.value.parent) open(middle.value.parent)
    return
  }
  const index = locate(x, y)
  const part = index === null ? undefined : visible.value[index]
  if (part?.hasChildren) open(part)
}

function onKey(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const inPath = path.value?.contains(event.target as Node)
  if (event.key === 'Escape' && middle.value.parent) {
    event.preventDefault()
    event.stopPropagation() // a pop-up around the chart stays open
    const left = middle.value.id
    open(middle.value.parent, inPath ? undefined : list => list.findIndex(part => part.id === left))
  } else if ((event.key === 'Enter' || event.key === ' ') && !inPath && current.value) {
    event.preventDefault()
    if (current.value.hasChildren) open(current.value, () => 0)
  }
}

const tip = computed(() => {
  const part = current.value
  if (!part) return null
  const place = inPixels(places.value.get(part.id)!)
  const above = part.path.slice(middle.value.depth + 1, -1)
  return {
    ...onCircle(centre.value.x, centre.value.y, (place.inner + place.outer) / 2, (place.from + place.to) / 2),
    title: above.length > 0 ? above.join(' / ') : undefined,
    rows: [
      { label: part.label, value: show(part.value), color: colorOf(part) },
      { label: `of ${middle.value.label || 'the total'}`, value: share(part.value, middle.value.value) },
    ],
  }
})
const table = computed(() => ({
  columns: ['Part', 'Value', 'Share'],
  rows: parts.value.map(part => [part.parent ? part.path.slice(1).join(' / ') : part.label, show(part.value), share(part.value, parts.value[0]!.value)]),
}))
const legendItems = computed(() => {
  const first = parts.value.filter(part => part.depth === 1)
  return props.legend && first.length > 1 && first.length <= CHART_COLORS.length ? first.map(part => ({ label: part.label, color: colorOf(part) })) : []
})
</script>

<template>
  <div class="remco-sunburst-chart" @keydown="onKey">
    <ChartFrame
      v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
      class="frame" :class="{ 'can-open': current?.hasChildren }" :label :height="tall" :table :tip :locate :count="visible.length"
      :duration :start :loading placeholder="circle" :legend="legendItems" @click="onClick"
    >
      <path v-if="visible.length === 0" class="empty" :d="partPath(centre.x, centre.y, holeRadius, radius - 2, 0, 1)" fill-rule="evenodd" />
      <g v-for="shape in shapes" :key="shape.part.id" class="part" :class="{ 'is-dimmed': shape.dimmed }" :style="{ '--part': shape.color }">
        <path class="shape" :d="shape.d" :fill-opacity="shape.alpha < 1 ? shape.alpha : undefined" fill-rule="evenodd" />
        <path v-if="shape.more" class="shape" :d="shape.more" :opacity="shape.ink" />
        <g v-if="shape.text" :opacity="shape.ink">
          <text class="label" :class="{ 'is-away': !shape.text.shown }" :transform="shape.text.transform" dy="0.35em">{{ shape.part.label }}</text>
        </g>
      </g>
      <circle v-if="middle.parent" class="back" :cx="centre.x" :cy="centre.y" :r="Math.max(0, holeRadius - 2)" />
      <g class="middle" :opacity="captionInk < 1 ? captionInk : undefined">
        <path v-if="middle.parent" class="arrow" :d="`M${centre.x - 4},${centre.y - caption.size * 0.5 - 23}l4,-4l4,4`" />
        <text class="name" :x="centre.x" :y="centre.y - caption.size * 0.5 - 3">{{ caption.name }}</text>
        <text class="value" :x="centre.x" :y="centre.y + caption.size * 0.5 + 2" :font-size="caption.size">{{ caption.value }}</text>
      </g>
    </ChartFrame>
    <nav ref="path" class="path" aria-label="Path">
      <ol>
        <li v-for="part in crumbs" :key="part.id">
          <button type="button" :aria-current="part === middle ? 'location' : undefined" @click="open(part)">{{ part.label || 'Start' }}</button>
        </li>
      </ol>
    </nav>
    <p class="spoken" aria-live="polite">{{ spoken }}</p>
  </div>
</template>

<style scoped>
.remco-sunburst-chart {
  position: relative;
  width: 100%;
  min-width: 0;
  color: var(--remco-chart-ink, currentcolor);
  container-type: inline-size;
}

/* Never higher than wide, also before the script runs. */
.frame :deep(.plot) {
  max-height: 100cqw;
}

.can-open {
  cursor: pointer;
}

.part {
  transition: opacity 0.35s ease;
}

.is-dimmed {
  opacity: 0.25;
}

.shape {
  fill: var(--part);
}

.empty {
  fill: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
}

.label {
  fill: #fff;
  font-size: 12px;
  font-weight: 500;
  text-anchor: middle;
  pointer-events: none;
  transition: opacity 0.35s ease;
}

/* Near-black on light parts, white on dark ones. */
@supports (color: oklch(from red l c h)) {
  .label {
    fill: oklch(from var(--part) clamp(0.17, (0.6 - l) * 1000, 1) 0 0);
  }
}

.is-away {
  opacity: 0;
}

.back {
  fill: currentcolor;
  fill-opacity: 0;
  cursor: pointer;
  transition: fill-opacity 0.35s ease;
}

.back:hover {
  fill-opacity: 0.08;
}

.middle {
  text-anchor: middle;
  fill: currentcolor;
  pointer-events: none;
}

.arrow {
  fill: none;
  stroke: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.name {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-weight: 500;
}

.value {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
  dominant-baseline: central;
}

.path ol {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 1.4;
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
</style>
