<script setup lang="ts">
import { computed, defineComponent, ref, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import { formatCompact, formatNumber, labelWidth, niceScale, pickLabels } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { useSmooth } from '../_shared/useSmooth'
import { axisOf, cutLine, domainOf, dotAt, mixStage, placeLabels, sameStage, trendOf } from './layout'
import type { Axis, Place, Stage } from './layout'

type Row = Record<string, string | number | null>

const props = withDefaults(defineProps<{
  /** One object per dot, such as { depth: 12, warmth: 18 }. Without both numbers there is no dot. */
  data: Row[]
  /** The key with the number for the horizontal axis. */
  x: string
  /** The key with the number for the vertical axis. */
  y: string
  /** The key with the number for the area of the dots. */
  size?: string
  /** The key with the group, which gives the colour. */
  group?: string
  /** The key with the name of the dot. */
  name?: string
  /** What the chart shows, for screen readers. */
  label: string
  xLabel?: string
  yLabel?: string
  sizeLabel?: string
  /** The axis shows at least these two values and everything between them. */
  xRange?: [number, number]
  yRange?: [number, number]
  /** The number that gets the largest circle. */
  sizeMax?: number
  /** The names of the dots that get a label, the most important first. */
  labels?: string[]
  trend?: boolean
  height?: number
  /** Texts at a dot: at is the name of the dot. */
  notes?: ChartNote[]
  /** From and to are numbers, on both axes. */
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number, key: string) => string
}>(), {
  size: undefined, group: undefined, name: undefined, xLabel: undefined, yLabel: undefined, sizeLabel: undefined, xRange: undefined, yRange: undefined, sizeMax: undefined,
  labels: () => [], trend: false, height: 380, notes: () => [], bands: () => [], background: 'none', grid: true, gridLines: 'solid', loading: false, legend: true, duration: 1.4, start: 85, format: undefined,
})

const REACH = 28 // how far from a dot the pointer may be, in pixels
const COLORS = 3 // more can't be told apart when every colour can touch every other
const OTHER = COLORS

// Renders its content by itself. While dots travel, only they are drawn again and not the whole frame with its table.
const Live = defineComponent((_props, { slots }) => () => slots.default?.())

const width = ref(640)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
// CSS plays the entrance, so a frame costs no script, however many dots there are.
const phase = ref<'waiting' | 'landing' | 'done'>('done')
const onProgress = (progress: number) => { phase.value = progress >= 1 ? 'done' : progress > 0 ? 'landing' : 'waiting' }

const numberOf = (row: Row, key?: string) => key !== undefined && typeof row[key] === 'number' ? row[key] : Number.NaN
const textOf = (row: Row, key?: string) => key === undefined ? '' : String(row[key] ?? '')
const small = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 })
const isSmall = (value: number) => value !== 0 && Math.abs(value) < 0.1
function show(value: number, key: string): string {
  if (!Number.isFinite(value)) return '–'
  return props.format?.(value, key) ?? (isSmall(value) ? small.format(value) : formatNumber(value))
}
const showTick = (value: number, key: string) => props.format || isSmall(value) ? show(value, key) : formatCompact(value)

// From left to right: the order in which the arrow keys walk.
const dots = computed(() => {
  const seen = new Map<string, number>()
  return props.data.map((row, i) => {
    const name = textOf(row, props.name)
    const count = seen.get(name) ?? 0
    seen.set(name, count + 1)
    // By name a dot is recognised in new data, also when the order is different.
    return { key: name ? `${name}/${count}` : `#${i}`, name, group: textOf(row, props.group), x: numberOf(row, props.x), y: numberOf(row, props.y), size: numberOf(row, props.size) }
  }).filter(dot => Number.isFinite(dot.x) && Number.isFinite(dot.y)).sort((a, b) => a.x - b.x || a.y - b.y)
})

// A group keeps its colour when the data changes. A new group takes a colour that is no longer in use.
let slots: string[] = []
const groups = computed(() => {
  const present = props.group === undefined ? [] : [...new Set(props.data.map(row => textOf(row, props.group)).filter(Boolean))]
  const next = slots.map(group => present.includes(group) ? group : '')
  for (const group of present) {
    if (next.includes(group)) continue
    const free = next.indexOf('')
    if (free >= 0) next[free] = group
    else if (next.length < COLORS) next.push(group)
  }
  slots = next.map((group, i) => group || slots[i] || '')
  return { names: next, others: present.some(group => !next.includes(group)) }
})
const slotOf = (group: string) => {
  if (props.group === undefined) return 0
  const slot = group ? groups.value.names.indexOf(group) : -1
  return slot < 0 ? OTHER : slot
}
const colorOf = (slot: number) => chartColor(slot === OTHER ? Infinity : slot)
const legendItems = computed(() => {
  const items = groups.value.names.map((label, slot) => ({ label, slot })).filter(item => item.label)
  if (groups.value.others) items.push({ label: 'Other', slot: OTHER })
  return items
})
const faded = computed(() => focused.value === null ? undefined : `only-${legendItems.value[focused.value]?.slot}`)

const domains = computed(() => ({ x: domainOf(dots.value.map(dot => dot.x), props.xRange), y: domainOf(dots.value.map(dot => dot.y), props.yRange) }))
const stage = computed<Stage>(() => {
  const x = axisOf(domains.value.x)
  const y = axisOf(domains.value.y)
  const largest = dots.value.reduce((max, dot) => dot.size > max ? dot.size : max, props.sizeMax ?? 0)
  // The area follows the value, so the radius follows its square root.
  const sizeOf = (size: number) => props.size === undefined ? 1 : size > 0 ? Math.sqrt(size / largest) : 0
  const places = new Map<string, Place>(dots.value.map(dot => [dot.key, { x: dot.x * x.scale + x.shift, y: dot.y * y.scale + y.shift, size: sizeOf(dot.size) }]))
  return { x, y, places, trend: props.trend ? trendOf([...places.values()]) : null }
})

// New data: remember where everything is now, and travel from there.
const trips = ref(0)
const clock = useSmooth(() => [trips.value], () => 0.9)
let from = stage.value
let left = 0
const travelled = () => trips.value === left ? 1 : (clock.value[0]! - left) / (trips.value - left)
watch(stage, (next, previous) => {
  if (sameStage(previous, next)) return
  from = mixStage(from, previous, travelled())
  left = clock.value[0]!
  trips.value++
})
const now = computed(() => mixStage(from, stage.value, travelled()))
const isTravelling = computed(() => travelled() < 1)
// The same dot stays chosen, wherever it is in the new list.
watch(dots, (next, previous) => {
  if (active.value === null) return
  const index = next.findIndex(dot => dot.key === previous[active.value!]?.key)
  active.value = index < 0 ? null : index
})

const names = computed(() => ({ x: props.xLabel ?? props.x, y: props.yLabel ?? props.y, size: props.size === undefined ? '' : props.sizeLabel ?? props.size }))
const ticks = computed(() => ({ x: niceScale(...domains.value.x).ticks, y: niceScale(...domains.value.y).ticks }))
const largestRadius = computed(() => {
  if (props.size === undefined) return dots.value.length > 300 ? 4 : 5
  // Smaller on a phone, and when there are so many dots that they would fill the plot.
  return Math.min(24, Math.max(13, width.value * 0.034), Math.max(5, 0.6 * Math.sqrt(width.value * props.height / Math.max(1, dots.value.length))))
})
const radiusOf = (size: number) => props.size === undefined ? size * largestRadius.value : Math.max(size > 0 ? 2 : 0, size * largestRadius.value)
const ring = computed(() => dots.value.length > 300 ? 1 : 2)
const box = computed(() => ({
  left: labelWidth(ticks.value.y.map(value => showTick(value, props.y))) + 14, right: width.value - 4,
  top: names.value.y || names.value.size ? 30 : 6, bottom: props.height - (names.value.x ? 54 : 30),
}))
// Room at the edges, so no dot sticks out of the plot.
const inset = computed(() => largestRadius.value + 8)
const toX = (part: number) => box.value.left + inset.value + part * (box.value.right - box.value.left - inset.value * 2)
const toY = (part: number) => box.value.bottom - inset.value - part * (box.value.bottom - box.value.top - inset.value * 2)
const circleOf = ({ x, y, size }: Place) => ({ x: toX(x), y: toY(y), r: radiusOf(size) })
const round = (value: number) => Math.round(value * 100) / 100

const slotByKey = new Map<string, number>()
const circles = computed(() => {
  // Dots that are leaving are no longer in the data, but keep their colour.
  for (const dot of dots.value) slotByKey.set(dot.key, slotOf(dot.group))
  const drawn = [...now.value.places].map(([key, place]) => ({ key, slot: slotByKey.get(key) ?? 0, at: round(place.x), ...circleOf(place) }))
  for (const key of slotByKey.keys()) if (!now.value.places.has(key)) slotByKey.delete(key)
  // Small dots on top of large ones.
  return drawn.sort((a, b) => b.r - a.r)
})
/** Where every dot is going, in the order of `dots`. */
const goals = computed(() => dots.value.map(dot => circleOf(stage.value.places.get(dot.key)!)))

function ticksOf(values: number[], axis: Axis, key: string, to: (part: number) => number, from: number, until: number, space: (labels: string[]) => number) {
  const all = values.map(value => ({ at: to(value * axis.scale + axis.shift), label: showTick(value, key) }))
  const visible = all.filter(tick => tick.at >= from && tick.at <= until)
  if (visible.length < 2) return visible
  // Halfway to a new scale the labels can be close together.
  return pickLabels(visible.length, Math.abs(visible[1]!.at - visible[0]!.at) * visible.length, space(visible.map(tick => tick.label))).map(i => visible[i]!)
}
const xTicks = computed(() => {
  const half = labelWidth(ticks.value.x.map(value => showTick(value, props.x))) / 2
  return ticksOf(ticks.value.x, now.value.x, props.x, toX, Math.max(box.value.left, half), Math.min(box.value.right, width.value - half), labels => labelWidth(labels) + 16)
})
const yTicks = computed(() => ticksOf(ticks.value.y, now.value.y, props.y, toY, box.value.top, box.value.bottom, () => 20))

const lineOf = (trend: Stage['trend']) => trend && cutLine(toX(0), toY(trend[0]), toX(1), toY(trend[1]), box.value.top, box.value.bottom)
const trendLine = computed(() => lineOf(now.value.trend))
const placed = computed(() => {
  const wanted = [...new Set(props.labels)].map(name => dots.value.findIndex(dot => dot.name !== '' && dot.name === name)).filter(index => index >= 0)
  return placeLabels(wanted.map(index => ({ index, width: labelWidth([dots.value[index]!.name]) })), goals.value, box.value, lineOf(stage.value.trend))
    .map(spot => ({ ...spot, ...goals.value[spot.index]!, key: dots.value[spot.index]!.key, name: dots.value[spot.index]!.name, at: round(stage.value.places.get(dots.value[spot.index]!.key)!.x) }))
})

const cut = (text: string, space: number) => labelWidth([text]) <= space ? text : `${text.slice(0, Math.max(1, Math.floor(space / 7.2) - 1)).trimEnd()}…`
const sizeNote = computed(() => {
  if (!names.value.size) return ''
  const note = `Circle size: ${names.value.size}`
  return labelWidth([note]) + labelWidth([names.value.y]) + 24 > width.value ? '' : note
})

const locate = (x: number, y: number) => dotAt(goals.value, x, y, REACH)
const chosen = computed(() => {
  const dot = active.value === null ? undefined : dots.value[active.value]
  const place = dot && now.value.places.get(dot.key)
  return dot && place ? { dot, slot: slotOf(dot.group), ...circleOf(place) } : null
})
const tip = computed(() => {
  if (!chosen.value) return null
  const { dot, slot, x, y, r } = chosen.value
  const half = width.value / 2
  return {
    // Next to the dot instead of on top of it, but on the same side of the middle.
    x: x > half ? Math.max(half + 0.1, x - r) : Math.min(half, x + r), y, title: dot.name || undefined,
    rows: [
      { label: names.value.x, value: show(dot.x, props.x) },
      { label: names.value.y, value: show(dot.y, props.y) },
      ...(props.size === undefined ? [] : [{ label: names.value.size, value: show(dot.size, props.size) }]),
      ...(dot.group ? [{ value: dot.group, color: colorOf(slot) }] : []),
    ],
  }
})
const valueToX = (value: string | number) => toX(Number(value) * now.value.x.scale + now.value.x.shift)
const valueToY = (value: number) => toY(value * now.value.y.scale + now.value.y.shift)
const notePlaces = computed(() => props.notes.flatMap((note) => {
  const dot = dots.value.find(one => one.name === note.at)
  const place = dot && now.value.places.get(dot.key)
  return dot && place ? [{ ...circleOf(place), text: note.text, color: colorOf(slotOf(dot.group)) }] : []
}))
const table = computed(() => ({
  columns: [...(props.name === undefined ? [] : [props.name]), names.value.x, names.value.y, ...(props.size === undefined ? [] : [names.value.size]), ...(props.group === undefined ? [] : [props.group])],
  rows: props.data.map(row => [
    ...(props.name === undefined ? [] : [textOf(row, props.name)]), show(numberOf(row, props.x), props.x), show(numberOf(row, props.y), props.y),
    ...(props.size === undefined ? [] : [show(numberOf(row, props.size), props.size)]), ...(props.group === undefined ? [] : [textOf(row, props.group)]),
  ]),
}))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:active="active" v-model:focused="focused"
    class="remco-scatter-chart" :label :height :table :tip :locate :count="dots.length" :duration :start :loading placeholder="dots"
    :legend="legend && legendItems.length > 1 ? legendItems.map(item => ({ label: item.label, color: colorOf(item.slot) })) : []"
    @update:progress="onProgress"
  >
    <Live>
      <ChartBehind v-bind="box" :background :bands :to-y="valueToY" :x-of="valueToX" />
      <ChartAxes v-bind="box" :lines="gridLines" :x="xTicks" :y="yTicks" :grid="grid ? 'both' : 'none'" />
      <text v-if="names.y" class="axis-name" x="0" y="12">{{ cut(names.y, width) }}</text>
      <text v-if="sizeNote" class="axis-name" :x="width" y="12" text-anchor="end">{{ sizeNote }}</text>
      <text v-if="names.x" class="axis-name" :x="width" :y="height - 6" text-anchor="end">{{ cut(names.x, width) }}</text>
    </Live>
    <g :class="[`is-${phase}`, faded, { 'is-travelling': isTravelling }]" :style="{ '--time': `${duration}s` }">
      <Live>
        <line v-if="trendLine" class="trend" v-bind="trendLine" pathLength="1" />
        <circle
          v-for="dot in circles" :key="dot.key" class="dot" :class="`of-${dot.slot}`" :style="{ '--at': dot.at, '--y': `${round(dot.y)}px`, '--r': `${round(dot.r + ring / 2)}px` }"
          :cx="round(dot.x)" :cy="round(dot.y)" :r="round(dot.r + ring / 2)" :fill="colorOf(dot.slot)" :stroke-width="ring"
        />
      </Live>
      <g v-if="chosen" class="chosen">
        <path :d="`M${box.left},${round(chosen.y)}H${round(chosen.x - chosen.r - 4)}M${round(chosen.x)},${round(chosen.y + chosen.r + 4)}V${box.bottom}`" />
        <circle class="halo" :cx="round(chosen.x)" :cy="round(chosen.y)" :r="round(chosen.r + 3)" />
        <circle :cx="round(chosen.x)" :cy="round(chosen.y)" :r="round(chosen.r)" :fill="colorOf(chosen.slot)" />
      </g>
      <g v-for="spot in placed" :key="spot.key" class="label" :style="{ '--at': spot.at }">
        <circle v-if="phase === 'landing'" class="ripple" :cx="round(spot.x)" :cy="round(spot.y)" :r="round(spot.r + 2)" />
        <text :x="round(spot.x + spot.dx)" :y="round(spot.y + spot.dy)" dy="0.35em" :text-anchor="spot.anchor">{{ spot.name }}</text>
      </g>
    </g>
    <ChartFront v-bind="box" :notes="notePlaces" :ready="phase === 'done'" />
  </ChartFrame>
</template>

<style scoped>
.axis-name {
  fill: var(--remco-chart-ink, currentcolor);
  font-size: 12px;
}

.dot {
  fill-opacity: 0.8;
  stroke: var(--remco-chart-surface, Canvas);
  transition: opacity 0.2s ease;
}

.only-0 .dot:not(.of-0),
.only-1 .dot:not(.of-1),
.only-2 .dot:not(.of-2),
.only-3 .dot:not(.of-3) {
  opacity: 0.14;
}

.trend {
  stroke: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  stroke-width: 2;
  stroke-linecap: round;
}

.label text {
  fill: var(--remco-chart-ink, currentcolor);
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 4;
  stroke-linejoin: round;
  paint-order: stroke;
  font-size: 12px;
  transition: opacity 0.3s ease;
}

/* A label waits until its dot has arrived. */
.is-travelling .label text {
  opacity: 0;
  transition: none;
}

.chosen {
  pointer-events: none;
}

.chosen path {
  fill: none;
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
}

.halo {
  fill: var(--remco-chart-surface, Canvas);
  stroke: var(--remco-chart-ink, currentcolor);
  stroke-width: 1.5;
}

/* The entrance: dots come down softly from left to right. */
.is-waiting :is(.dot, .trend, .label) {
  opacity: 0;
}

.is-landing .dot {
  animation: land calc(var(--time) * 0.5) calc(var(--time) * 0.48 * var(--at)) cubic-bezier(0.22, 1, 0.36, 1) backwards;
}

.is-landing .label text {
  animation: appear calc(var(--time) * 0.3) calc(var(--time) * (0.2 + 0.48 * var(--at))) ease-out backwards;
}

.is-landing .trend {
  stroke-dasharray: 1 1;
  animation: draw calc(var(--time) * 0.7) calc(var(--time) * 0.28) cubic-bezier(0.4, 0, 0.2, 1) backwards;
}

.ripple {
  fill: none;
  stroke: var(--remco-chart-ink, currentcolor);
  opacity: 0;
  animation: ripple calc(var(--time) * 0.4) calc(var(--time) * (0.1 + 0.48 * var(--at))) ease-out;
  transform-box: fill-box;
  transform-origin: center;
}

/* No transform or opacity: the browser would give each of 1,000 dots its own layer, and drop frames. */
@keyframes land {
  from {
    cy: calc(var(--y) - 34px);
    r: calc(var(--r) * 1.7);
    fill-opacity: 0;
    stroke-opacity: 0;
  }

  45% {
    fill-opacity: 0.8;
    stroke-opacity: 1;
  }
}

@keyframes appear {
  from {
    opacity: 0;
  }
}

@keyframes draw {
  from {
    stroke-dashoffset: 1;
  }
}

@keyframes ripple {
  from {
    opacity: 0.7;
  }

  to {
    opacity: 0;
    transform: scale(2.4);
  }
}
</style>
