<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { easeOut, formatCompact, formatNumber, labelWidth, onCircle } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'
import { placeSlices, slicePath } from './slice'

const props = withDefaults(defineProps<{
  /** One object per part. Zero, null and negative values are only in the table. */
  data: Array<{ label: string, value: number | null, color?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  /** Size of the hole, in % of the pie. */
  hole?: number
  /** The most slices, with the one for the rest included. */
  max?: number
  /** Name of the slice for the rest. */
  other?: string
  /** Rounding of the corners in pixels. */
  radius?: number
  labels?: 'auto' | 'list' | 'none'
  /** Text in the hole. Empty shows the total. */
  center?: string
  /** Small text below it. */
  caption?: string
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), { height: 320, hole: 66, max: 6, other: 'Other', radius: 5, labels: 'auto', center: '', caption: 'Total', loading: false, duration: 1.2, start: 85, format: undefined })

defineSlots<{ default?: (props: { total: number, active: { label: string, value: number, share: number } | null }) => unknown }>()

const GAP = 2
const LIFT = 6
const LABEL_HEIGHT = 38
const OTHER_COLOR = '#8a8a8a'

const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)

const rows = computed(() => props.data.map(row => ({
  label: String(row.label ?? ''), color: row.color, value: typeof row.value === 'number' && Number.isFinite(row.value) ? row.value : Number.NaN,
})))
const total = computed(() => rows.value.reduce((sum, row) => row.value > 0 ? sum + row.value : sum, 0))

/** Which rows get their own slice. The smallest ones go together. */
const kept = computed(() => {
  const drawn = rows.value.map((_, i) => i).filter(i => rows.value[i]!.value > 0)
  const most = Math.max(2, Math.round(props.max) || 2)
  if (drawn.length <= most) return new Set(drawn)
  return new Set([...drawn].sort((a, b) => rows.value[b]!.value - rows.value[a]!.value || a - b).slice(0, most - 1))
})
// A row keeps the colour of its own place. Only after the eighth it takes one that is free.
const colors = computed(() => {
  const free = Array.from({ length: 8 }, (_, i) => i).filter(i => !kept.value.has(i))
  return rows.value.map((row, i) => chartColor(i < 8 || !kept.value.has(i) ? i : free.shift() ?? i, row.color))
})

// Place 0 is the rest, place i + 1 is row i. So a slice can glide into the rest.
const sizes = computed(() => {
  const own = rows.value.map((row, i) => kept.value.has(i) ? row.value : 0)
  const rest = rows.value.reduce((sum, row, i) => row.value > 0 && !kept.value.has(i) ? sum + row.value : sum, 0)
  return [rest, ...own]
})
const smooth = useSmooth(() => sizes.value)
const smoothTotal = useSmooth(() => [total.value])

/** What is drawn, clockwise from the top: the rows in their own order, the rest last. */
const slices = computed(() => [...rows.value.map((_, i) => i + 1), 0].filter(place => sizes.value[place]! > 0).map((place) => {
  const row = rows.value[place - 1]
  const value = sizes.value[place]!
  return { place, label: row?.label ?? props.other, value, share: value / total.value, color: row ? colors.value[place - 1]! : OTHER_COLOR }
}))

const largest = computed(() => Math.max(1, Math.min(props.height, width.value) / 2 - LIFT - 4))
// Labels beside the slices also need some space above and below the pie.
const outer = computed(() => beside.value ? largest.value - LABEL_HEIGHT / 2 : largest.value)
const inner = computed(() => outer.value * Math.min(90, Math.max(0, props.hole)) / 100)
const middle = computed(() => ({ x: width.value / 2, y: props.height / 2 }))
const opened = computed(() => easeOut(progress.value))
// The entrance starts as a thin ring that gets thicker while it opens.
const drawnInner = computed(() => outer.value - (outer.value - inner.value) * (0.2 + 0.8 * opened.value))

function around(values: readonly number[], size: number) {
  const order = [...rows.value.map((_, i) => i + 1), 0]
  const places = placeSlices(order.map(place => values[place] ?? 0), order.map(place => sizes.value[place]! > 0), (GAP + 1.5) / (Math.PI * 2 * size))
  return new Map(order.map((place, i) => [place, places[i]!]))
}
const turns = computed(() => around(smooth.value, outer.value))
const shapes = computed(() => [...turns.value].filter(([, { from, to }]) => to > from).map(([place, { from, to }], _, all) => {
  const index = slices.value.findIndex(slice => slice.place === place)
  const lifted = index >= 0 && index === active.value && all.length > 1
  const { x, y } = onCircle(0, 0, lifted ? LIFT : 0, (from + to) / 2)
  return {
    place, color: place > 0 ? colors.value[place - 1]! : OTHER_COLOR, move: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`,
    d: slicePath(drawnInner.value, outer.value, from * opened.value, to * opened.value, all.length > 1 ? GAP : 0, Math.max(0, props.radius)),
  }
}))

// Labels beside the slices, spread out so they never touch each other.
function placeLabels(places: Map<number, { from: number, to: number }>, size: number) {
  const all = slices.value.map((slice, i) => {
    const { from, to } = places.get(slice.place)!
    const turn = (from + to) / 2
    return { ...slice, i, turn, side: turn < 0.5 ? 1 : -1, y: onCircle(0, middle.value.y, size + 16, turn).y }
  })
  const [top, bottom] = [LABEL_HEIGHT / 2, props.height - LABEL_HEIGHT / 2]
  for (const side of [1, -1]) {
    const column = all.filter(label => label.side === side).sort((a, b) => a.y - b.y || (a.turn - b.turn) * side)
    column.forEach((label, i) => { label.y = Math.max(label.y, i > 0 ? column[i - 1]!.y + LABEL_HEIGHT : top) })
    column.reverse().forEach((label, i) => { label.y = Math.min(label.y, i > 0 ? column[i - 1]!.y - LABEL_HEIGHT : bottom) })
  }
  return all.map((label) => {
    // As close to the circle as the nearest corner of the text allows.
    const edge = onCircle(middle.value.x, middle.value.y, size + LIFT + 3, label.turn)
    const bend = onCircle(middle.value.x, middle.value.y, size + 16, label.turn)
    const closest = Math.max(0, Math.abs(label.y - middle.value.y) - LABEL_HEIGHT / 2)
    const away = Math.max(Math.sqrt(Math.max(0, (size + 12) ** 2 - closest ** 2)), Math.abs(bend.x - middle.value.x)) + 14
    const x = middle.value.x + away * label.side
    const points = [edge, { x: bend.x, y: label.y }, { x: x - 7 * label.side, y: label.y }].map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')
    // Pushed so far by the others that its line would cross the pie? Then it doesn't fit either.
    const clear = Math.hypot(bend.x - middle.value.x, label.y - middle.value.y) > size + 2
    return { ...label, x, points, fits: clear && away + labelWidth([label.label], 14) <= width.value / 2 && label.y >= top - 1 }
  })
}
const beside = computed(() => {
  const size = largest.value - LABEL_HEIGHT / 2
  return props.labels === 'auto' && size > 30 && slices.value.length > 0 && placeLabels(around(sizes.value, size), size).every(label => label.fits)
})
const placedLabels = computed(() => beside.value ? placeLabels(turns.value, outer.value) : [])
// The server doesn't know the width. It sends the list along for narrow screens,
// so the page below the chart doesn't move when the browser takes over.
const measured = ref(false)
onMounted(() => { measured.value = true })
const listed = computed(() => props.labels !== 'none' && (!beside.value || !measured.value) && slices.value.length > 0)
/** The labels appear one after the other, when the slices are almost in place. */
const shown = (turn: number) => progress.value >= 1 ? 1 : Math.min(1, Math.max(0, (progress.value - 0.6 - turn * 0.2) / 0.2))

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
function percent(share: number, digits = 0): string {
  const step = 10 ** -digits
  const value = share * 100
  if (value > 0 && value < step) return `<${step}%`
  if (value < 100 && value > 100 - step) return `>${100 - step}%`
  return `${Number(value.toFixed(digits))}%`
}

// The text in the hole gets smaller, then shorter, and leaves when there is no room.
const amount = computed(() => {
  const now = smoothTotal.value[0]! * (progress.value < 1 ? opened.value : 1)
  return Number.isInteger(total.value) ? Math.round(now) : Number(now.toFixed(2))
})
const sizeOf = (text: string) => Math.min(42, inner.value * 1.6 / Math.max(1, text.length * 0.58))
const inHole = computed(() => {
  // Measured with the final number, so the size stays the same while it counts.
  const short = !props.center && !props.format && sizeOf(show(total.value)) < 24
  const write = short ? formatCompact : show
  return { text: props.center || write(amount.value), size: sizeOf(props.center || write(total.value)) }
})
const captionFits = computed(() => props.caption !== '' && labelWidth([props.caption], 13) <= inner.value * 1.6 && inner.value > 40)

function locate(x: number, y: number): number | null {
  const [dx, dy] = [x - middle.value.x, y - middle.value.y]
  const distance = Math.hypot(dx, dy)
  if (distance > outer.value + 12 || distance < inner.value - 12) return null
  const turn = (Math.atan2(dy, dx) / (Math.PI * 2) + 1.25) % 1
  const round = Math.PI * 2 * distance
  let best: number | null = null
  let closest = 12
  slices.value.forEach(({ place }, i) => {
    const { from, to } = turns.value.get(place)!
    // Thin slices react to a pointer that is close, thick ones only on the slice itself.
    const apart = Math.abs(turn - (from + to) / 2)
    const away = Math.min(apart, 1 - apart) * round
    if ((to - from) * round < 24 && away < closest) [best, closest] = [i, away]
    else if (best === null && turn >= from && turn < to) best = i
  })
  return best
}

const tip = computed(() => {
  const slice = active.value === null ? undefined : slices.value[active.value]
  if (!slice) return null
  const { from, to } = turns.value.get(slice.place)!
  const rows = [{ value: show(slice.value), color: slice.color }, { value: percent(slice.share, 1) }]
  // Beside the pie when there is room, so it doesn't cover the hole.
  const edge = onCircle(middle.value.x, middle.value.y, outer.value + LIFT, (from + to) / 2)
  const wide = Math.max(labelWidth([slice.label, rows[1]!.value], 14), labelWidth([rows[0]!.value], 14) + 20) + 24
  const x = edge.x >= middle.value.x ? edge.x + wide + 24 : edge.x - wide - 24
  if (x >= 0 && x <= width.value) return { x, y: edge.y, title: slice.label, rows }
  return { ...onCircle(middle.value.x, middle.value.y, (inner.value + outer.value) / 2, (from + to) / 2), title: slice.label, rows }
})
/** Names behind the tooltip fade, so none is cut in half. The tooltip is about 80 pixels high. */
function covered(label: { side: number, y: number }): boolean {
  if (!tip.value || (tip.value.x >= middle.value.x) !== (label.side === 1)) return false
  const top = tip.value.y - 80 * tip.value.y / props.height
  return label.y + LABEL_HEIGHT / 2 > top && label.y - LABEL_HEIGHT / 2 < top + 80
}
const table = computed(() => ({
  columns: [props.label, props.caption || 'Value', '%'],
  rows: rows.value.map(row => [row.label, show(row.value), row.value > 0 ? percent(row.value / total.value, 1) : '–']),
}))
</script>

<template>
  <div class="remco-pie-chart">
    <div class="pie">
      <ChartFrame
        v-model:width="width" v-model:progress="progress" v-model:active="active"
        :label :height :table :tip :locate :count="slices.length" :duration :start :loading placeholder="circle"
      >
        <g :transform="`translate(${middle.x} ${middle.y})`">
          <path v-if="slices.length === 0" class="empty" :d="slicePath(inner, outer, 0, 1, 0, 0)" />
          <path v-for="shape in shapes" :key="shape.place" class="slice" :d="shape.d" :fill="shape.color" :style="{ transform: shape.move }" />
        </g>
        <Transition v-for="item in placedLabels" :key="item.place" name="side">
          <g :key="item.side" class="label">
            <g class="name-beside" :class="{ 'is-covered': covered(item) }" :opacity="shown(item.turn)">
              <polyline :points="item.points" />
              <text :x="item.x" :y="item.y" dy="-0.2em" :text-anchor="item.side === 1 ? 'start' : 'end'">{{ item.label }}</text>
              <text class="share" :x="item.x" :y="item.y" dy="1.1em" :text-anchor="item.side === 1 ? 'start' : 'end'">{{ percent(item.share) }}</text>
            </g>
          </g>
        </Transition>
      </ChartFrame>
      <div v-if="inner > 24" class="hole">
        <div :style="{ maxWidth: `${inner * 1.6}px` }">
          <slot :total :active="active === null ? null : slices[active] ?? null">
            <p v-if="inHole.size >= 12" class="center" :style="{ fontSize: `${inHole.size.toFixed(1)}px` }">{{ inHole.text }}</p>
            <p v-if="captionFits" class="caption">{{ caption }}</p>
          </slot>
        </div>
      </div>
    </div>
    <!-- Screen readers get the table instead. -->
    <ul v-if="listed" class="list" :class="{ 'is-narrow-only': beside }" aria-hidden="true">
      <li
        v-for="(slice, i) in slices" :key="slice.place" :class="{ 'is-active': active === i }"
        @pointerenter="active = i" @pointerleave="active = null" @click="active = i"
      >
        <span class="swatch" :style="{ background: slice.color }" />
        <span class="name">{{ slice.label }}</span>
        <span>{{ show(slice.value) }}</span>
        <span class="percent">{{ percent(slice.share) }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.remco-pie-chart {
  min-width: 0;
  color: var(--remco-chart-ink, currentcolor);
}

.pie {
  position: relative;
}

.slice {
  transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.empty {
  fill: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
  fill-rule: evenodd;
}

.label text {
  fill: currentcolor;
  font-size: 14px;
}

.label .share {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.label polyline {
  fill: none;
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  stroke-linejoin: round;
}

.name-beside {
  transition: opacity 0.14s ease-out;
}

.is-covered {
  opacity: 0;
}

/* A label that changes sides fades out here and in there. */
.side-enter-active,
.side-leave-active {
  transition: opacity 0.3s ease;
}

.side-enter-from,
.side-leave-to {
  opacity: 0;
}

.hole {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  text-align: center;
  pointer-events: none;
}

.center,
.caption {
  margin: 0;
}

.center {
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  letter-spacing: -0.02em;
  white-space: nowrap;
}

.caption {
  margin-top: 4px;
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 13px;
  line-height: 1.3;
}

.list {
  max-width: 420px;
  margin: 20px auto 0;
  padding: 0;
  font-size: 14px;
  line-height: 1.4;
  list-style: none;
}

@media (width > 480px) {
  .is-narrow-only {
    display: none;
  }
}

.list li {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 0;
  padding: 9px 0;
  font-variant-numeric: tabular-nums;
}

.list li + li {
  border-top: 1px solid var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
}

.swatch {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 3px;
  transition: scale 0.2s ease;
}

.is-active .swatch {
  scale: 1.4;
}

.name {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.percent {
  min-width: 3em;
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  text-align: right;
}

@media (prefers-reduced-motion: reduce) {
  .slice,
  .swatch,
  .name-beside,
  .side-enter-active,
  .side-leave-active {
    transition: none;
  }
}
</style>
