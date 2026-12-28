<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import { formatCompact, formatNumber, linear, niceScale, pickLabels } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { useSmooth } from '../_shared/useSmooth'
import { alongPath, boxPath, boxStats, carry, crossPath, diamondPath, dotsPath, ringsPath, stage, thinOut, widest, wrapName } from './boxes'
import type { BoxStats, BoxSummary } from './boxes'

const props = withDefaults(defineProps<{
  /** One object per group: { route: 'North', minutes: [3, 8, 5] }. Instead of a list, a box that is already worked out: { min, q1, median, q3, max, outliers }. */
  data: Array<Record<string, string | number | Array<number | null> | BoxSummary | null>>
  /** The key with the name of each group. */
  x: string
  series: Array<{ key: string, label?: string, color?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  direction?: 'vertical' | 'horizontal'
  /** How far the whiskers go: to the furthest value, or at most 1.5 times the box. */
  whisker?: 'range' | 'iqr'
  /** Shows the values beyond the whiskers. */
  outliers?: boolean
  /** Shows the mean as a small diamond. */
  mean?: boolean
  /** Shows every value: beside the box, or on it when there is no room. */
  points?: boolean
  thickness?: number
  radius?: number
  /** With group, the series differ in how full their boxes are. */
  colorBy?: 'series' | 'group'
  /** A dashed line at this value. */
  target?: number
  targetLabel?: string
  /** For standing boxes. */
  notes?: ChartNote[]
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  height: 320, direction: 'vertical', whisker: 'iqr', outliers: true, mean: false, points: false, thickness: 40, radius: 4, colorBy: 'series',
  target: undefined, targetLabel: 'Target', notes: () => [], bands: () => [], background: 'none',
  grid: true, gridLines: 'solid', loading: false, legend: true, duration: 1.6, start: 85, format: undefined,
})

const LINE = 15 // the height of a line of text
const MOST = 400 // the most dots per box: more only makes a solid block
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
const clip = useId()

const horizontal = computed(() => props.direction === 'horizontal')
const names = computed(() => props.data.map(row => String(row[props.x] ?? '')))
const kinds = computed(() => props.series.map((one, s) => ({ ...one, label: one.label ?? one.key, color: chartColor(s, one.color) })))
const count = computed(() => props.data.length)
const perGroup = computed(() => props.series.length)

const stats = computed(() => props.data.map(row => props.series.map(({ key }) => boxStats(row[key], props.whisker))))
const reach = computed(() => {
  let [min, max] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
  const add = (value: number | undefined) => {
    if (value === undefined || !Number.isFinite(value)) return
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  for (const box of stats.value.flat()) {
    if (!box) continue
    add(box.low)
    add(box.high)
    if (props.mean) add(box.mean)
    for (const list of [props.outliers ? box.outliers : [], props.points ? box.values : []]) {
      add(list[0])
      add(list.at(-1))
    }
  }
  add(props.target)
  return { min, max }
})
/** Small steps, because the scale starts near the lowest value and empty space at its ends is a waste. */
const scale = computed(() => niceScale(reach.value.min, reach.value.max, horizontal.value ? 7 : Math.max(2, Math.min(9, Math.round((props.height - 44) / 40)))))
const tickWidth = computed(() => widest(scale.value.ticks.map(formatCompact)))

const hasTarget = computed(() => typeof props.target === 'number' && Number.isFinite(props.target) && count.value > 0)
// The plot and the names beside or below it. All from the final numbers, so nothing shakes during a glide.
const layout = computed(() => {
  const groups = Math.max(1, count.value)
  if (horizontal.value) {
    // Room above the boxes for the name of the target.
    const top = hasTarget.value ? 24 : 4
    const bottom = props.height - 34
    const band = (bottom - top) / groups
    const most = Math.min(3, Math.max(1, Math.floor(band / LINE)))
    const labels = pickLabels(count.value, bottom - top, LINE).map(i => ({ i, lines: wrapName(names.value[i]!, width.value * 0.34, most) }))
    const left = Math.max(widest(labels.flatMap(label => label.lines)) + 14, tickWidth.value / 2)
    return { left, right: width.value - Math.max(tickWidth.value / 2, 4), top, bottom, band, labels, namesAt: left - 14 }
  }
  const left = tickWidth.value + 14
  const right = width.value - 4
  const band = (right - left) / groups
  let labels = names.value.map((name, i) => ({ i, lines: wrapName(name, band - 4, 3) }))
  if (labels.some(({ i, lines }) => lines.join(' ') !== names.value[i]!.trim().split(/\s+/).join(' '))) {
    // Too narrow for every name: show some of them, each on one line.
    const short = names.value.map(name => wrapName(name, 110, 1))
    labels = pickLabels(count.value, right - left, widest(short.flat()) + 14).map(i => ({ i, lines: short[i]! }))
  }
  const rows = labels.reduce((most, label) => Math.max(most, label.lines.length), 1)
  return { left, right, top: 10, bottom: props.height - 34 - (rows - 1) * LINE, band, labels, namesAt: props.height - 12 - (rows - 1) * LINE }
})

/** The boxes of one group in a band of this width. `beside` (0 to 1) is how much room the dots get next to each box. */
function arrange(band: number, lanes: number, beside: number) {
  const room = band * 0.82
  const gap = Math.min(10, room / lanes * 0.2)
  const lane = (room - gap * (lanes - 1)) / lanes
  const extra = (props.thickness * 0.7 + 8) * beside
  const thickness = Math.max(0.5, Math.min(props.thickness, lane - extra))
  return { gap, thickness, extra, lane: thickness + extra, size: (thickness + extra) * lanes + gap * (lanes - 1) }
}
const besideFits = computed(() => {
  const lanes = Math.max(1, perGroup.value)
  return props.points && arrange(layout.value.band, lanes, 1).thickness >= Math.min(props.thickness, arrange(layout.value.band, lanes, 0).thickness)
})

// First the scale, the number of groups and lanes, and the room for dots. Then seven numbers for each box:
// its five values, the mean and how much it is there (0 to 1). Every group has the same number of
// places, so a series that joins doesn't mix up the others and unfolds instead of appearing.
const HEAD = 5
const EACH = 7
const lanesEach = computed(() => Math.max(8, perGroup.value))
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, Math.max(1, count.value), Math.max(1, perGroup.value), besideFits.value ? 1 : 0,
  ...stats.value.flatMap(row => Array.from({ length: lanesEach.value }, (_, s) => {
    const box = row[s]
    return box ? [box.low, box.q1, box.median, box.q3, box.high, box.mean, 1] : [...Array.from({ length: EACH - 1 }, () => Number.NaN), 0]
  }).flat()),
])
const toValue = computed(() => {
  const { left, right, top, bottom } = layout.value
  return linear([smooth.value[0]!, smooth.value[1]!], horizontal.value ? [left, right] : [bottom, top])
})
const across = computed(() => horizontal.value ? { from: layout.value.top, to: layout.value.bottom } : { from: layout.value.left, to: layout.value.right })
const band = computed(() => (across.value.to - across.value.from) / smooth.value[2]!)
const groups = computed(() => arrange(band.value, smooth.value[3]!, smooth.value[4]!))
const gliding = computed(() => smooth.value[2] !== Math.max(1, count.value))
const centre = (i: number) => across.value.from + (i + 0.5) * band.value
const sideOf = (i: number, s: number) => centre(i) - groups.value.size / 2 + s * (groups.value.lane + groups.value.gap)

/** The values that get a dot of their own. An outlier already has a ring. */
const dots = computed(() => stats.value.map(row => row.map((box) => {
  if (!box) return { points: [], outliers: [] }
  const rings = props.outliers ? thinOut(box.outliers, MOST) : []
  const points = props.points ? box.values.filter(value => rings.length === 0 || (value >= box.low && value <= box.high)) : []
  return { points: thinOut(points, MOST), outliers: rings }
})))
const fillOf = (s: number) => props.colorBy === 'group' && perGroup.value > 1 ? Math.max(0.04, 0.5 - s * 0.4 / Math.max(1, perGroup.value - 1)) : 0.24

const marks = computed(() => stats.value.flatMap((row, i) => row.flatMap((box, s) => {
  if (!box) return []
  const at = HEAD + (i * lanesEach.value + s) * EACH
  const now = smooth.value.slice(at, at + 5)
  const [mean, present] = [smooth.value[at + 5]!, smooth.value[at + 6]!]
  const flat = horizontal.value
  const { thickness, extra } = groups.value
  const side = sideOf(i, s)
  const middle = side + thickness / 2
  const [low, q1, median, q3, high] = now.map(toValue.value) as [number, number, number, number, number]

  // One box after another: the median, the box from there, the whiskers, and then the outliers.
  const all = stats.value.length * perGroup.value
  const wait = all > 1 ? 0.35 * (i * perGroup.value + s) / (all - 1) : 0
  const time = progress.value >= 1 ? 1 : (progress.value - wait) / 0.65
  const [line, open, reaching, landing] = [stage(time, 0, 0.35) * present, stage(time, 0.2, 0.6) * present, stage(time, 0.5, 0.85) * present, stage(time, 0.7, 1) * present]
  const unfold = (place: number) => median + (place - median) * open
  const [from, to] = [unfold(q1), unfold(q3)]
  const [lowEnd, highEnd] = [from + (low - from) * reaching, to + (high - to) * reaching]
  // The corners are round, so a median close to an edge is a little shorter there.
  const corner = Math.min(props.radius, thickness / 2, Math.abs(to - from) / 2)
  const deep = Math.min(Math.abs(median - from), Math.abs(to - median))
  const inset = deep < corner ? (corner - deep) ** 2 / Math.max(1, corner) / 2 : 0
  const cap = Math.min(thickness * 0.22, 8)
  const place = (value: number) => toValue.value(carry(value, [box.low, box.q1, box.median, box.q3, box.high], now))
  const ring = Math.min(3.5, Math.max(1.5, thickness * 0.3))
  const beside = smooth.value[4]!
  const spread = thickness * 0.6
  const own = dots.value[i]![s]!
  const outside = (value: number) => (value > box.median ? 1 : -1) * (flat ? 1 : -1) * 14 * (1 - landing)
  const color = props.colorBy === 'group' ? chartColor(i) : kinds.value[s]!.color
  return [{
    key: `${i}-${s}`, i, s, color, landing, low, high, q1, q3, middle, median,
    line: crossPath(median, middle, Math.max(0, thickness / 2 - inset) * line, flat),
    body: open > 0 ? boxPath(from, to, side, thickness, props.radius, flat) : '',
    whiskers: reaching > 0
      ? alongPath(from, lowEnd, middle, flat) + (low === q1 ? '' : crossPath(lowEnd, middle, cap * reaching, flat))
      + alongPath(to, highEnd, middle, flat) + (high === q3 ? '' : crossPath(highEnd, middle, cap * reaching, flat))
      : '',
    mean: props.mean && Number.isFinite(mean) && landing > 0 ? diamondPath(toValue.value(mean), middle, Math.min(5, thickness * 0.4) * landing, flat) : '',
    // The dots spread from the median, together with the box.
    points: open > 0 ? dotsPath(own.points.map(value => unfold(place(value))), side + (thickness - spread) / 2 * (1 - beside) + (thickness + 8) * beside, spread + (extra - 8 * beside - spread) * beside, flat) : '',
    dot: Math.min(4.5, Math.max(2.5, thickness * 0.16)),
    outliers: landing > 0 ? ringsPath(own.outliers.map(value => place(value) + outside(value)), middle, ring, flat) : '',
  }]
})))

const nameLabels = computed(() => {
  const { labels, namesAt } = layout.value
  let free = Number.NEGATIVE_INFINITY
  return labels.flatMap(({ i, lines }) => {
    const middle = centre(i)
    if (middle > across.value.to) return []
    if (horizontal.value) return lines.map((text, l) => ({ key: `${i}-${l}`, text, x: namesAt, y: middle + (l - (lines.length - 1) / 2) * LINE }))
    // Names at the sides move inwards, so they are never cut off.
    const half = widest(lines) / 2
    const x = Math.max(half, Math.min(width.value - half, middle))
    if (x - half < free) return []
    free = x + half + 2
    return lines.map((text, l) => ({ key: `${i}-${l}`, text, x, y: namesAt + l * LINE }))
  })
})
const inPlot = (at: number) => horizontal.value ? at > layout.value.left - 1 && at < layout.value.right + 1 : at > layout.value.top - 1 && at < layout.value.bottom + 1
const ticks = computed(() => {
  const all = scale.value.ticks
  // Labels below the plot need room beside each other. Skips some, never zero.
  const space = (layout.value.right - layout.value.left) / Math.max(1, all.length - 1)
  const step = horizontal.value ? Math.max(1, Math.ceil((tickWidth.value + 8) / space)) : 1
  return all.filter((_, i) => (i - Math.max(0, all.indexOf(0))) % step === 0).map(value => ({ at: toValue.value(value), label: formatCompact(value) }))
    // During a glide the new scale starts outside the plot. Don't draw over the names.
    .filter(({ at }) => inPlot(at))
})
/** The scale doesn't have to start at zero. When zero is on it, it gets a stronger line. */
const zeroAt = computed(() => {
  const at = toValue.value(0)
  return scale.value.min <= 0 && scale.value.max >= 0 && inPlot(at) ? at : null
})

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
const between = (from: number, to: number) => `${show(from)} – ${show(to)}`
const titleOf = (i: number, s: number) => perGroup.value > 1 ? `${names.value[i]} · ${kinds.value[s]!.label}` : names.value[i]!
function locate(x: number, y: number): number | null {
  if (count.value === 0 || perGroup.value === 0) return null
  const at = horizontal.value ? y : x
  const i = Math.max(0, Math.min(count.value - 1, Math.floor((at - across.value.from) / band.value)))
  const s = Math.floor((at - sideOf(i, 0) + groups.value.gap / 2) / (groups.value.lane + groups.value.gap))
  return i * perGroup.value + Math.max(0, Math.min(perGroup.value - 1, s))
}
/** The numbers of a box in at most `room` pixels: ranges when they fit, else one number per line, from high to low. */
function rowsOf(box: BoxStats, room: number) {
  const rest = [
    ...Number.isFinite(box.mean) ? [{ label: 'Mean', value: show(box.mean) }] : [],
    ...Number.isFinite(box.count) ? [{ label: box.count === 1 ? 'Value' : 'Values', value: formatNumber(box.count) }] : [],
  ]
  const median = { label: 'Median', value: show(box.median) }
  const ranges = [{ label: 'Middle half', value: between(box.q1, box.q3) }, { label: 'Whiskers', value: between(box.low, box.high) }]
  // The text of the tooltip is a little larger than 12px, and its values are bold.
  if (widest(ranges.map(row => row.value + row.label)) * 1.12 + 8 <= room) return [median, ...ranges, ...rest]
  return [
    { label: 'Whisker', value: show(box.high) }, { label: 'Quartile', value: show(box.q3) }, median,
    { label: 'Quartile', value: show(box.q1) }, { label: 'Whisker', value: show(box.low) }, ...rest,
  ]
}
const tip = computed(() => {
  if (active.value === null || perGroup.value === 0) return null
  const [i, s] = [Math.floor(active.value / perGroup.value), active.value % perGroup.value]
  const row = stats.value[i]
  if (!row) return null
  const box = row[s]
  const mark = marks.value.find(one => one.i === i && one.s === s)
  const { left, right, top, bottom } = layout.value
  const side = sideOf(i, s)
  const far = side + groups.value.lane
  const title = titleOf(i, s)
  const half = width.value / 2
  // Beside a standing box. The tooltip opens towards the middle of the chart.
  const x = horizontal.value ? (mark ? mark.median : (left + right) / 2) : (side + far) / 2 > half ? Math.max(half + 0.1, side) : Math.min(half, far)
  const rows = box ? rowsOf(box, Math.max(x, width.value - x) - 14 - 24) : [{ value: 'No values' }]
  if (horizontal.value) {
    // Below the box in the upper half and above it in the lower half, so it stays visible.
    const about = 46 + rows.length * 19
    const edge = (side + far) / 2 > props.height / 2 ? side - 8 - about : far + 8
    const y = about < props.height * 0.9 ? edge / (1 - about / props.height) : (side + far) / 2
    return { x, y: Math.max(0, Math.min(props.height, y)), title, rows }
  }
  return { x, y: mark ? mark.median : (top + bottom) / 2, title, rows }
})
const table = computed(() => ({
  columns: [props.x, 'Lower whisker', 'First quartile', 'Median', 'Third quartile', 'Upper whisker', 'Mean', 'Outliers', 'Values'],
  rows: stats.value.flatMap((row, i) => row.map((box, s) => [
    titleOf(i, s),
    ...box
      ? [box.low, box.q1, box.median, box.q3, box.high, box.mean].map(show).concat(formatNumber(box.outliers.length), Number.isFinite(box.count) ? formatNumber(box.count) : '–')
      : Array.from({ length: 8 }, () => '–'),
  ])),
}))
const isDimmed = (i: number, s: number) => focused.value !== null ? focused.value !== s : active.value !== null && active.value !== i * perGroup.value + s
const legendItems = computed(() => kinds.value.map(({ label, color }, s) => ({
  label, color: props.colorBy === 'group' ? `color-mix(in srgb, currentcolor ${Math.round(fillOf(s) * 170)}%, transparent)` : color,
})))

// --- What goes behind and in front of the boxes --------------------------------
const plot = computed(() => ({ left: layout.value.left, right: layout.value.right, top: layout.value.top, bottom: layout.value.bottom, horizontal: horizontal.value }))
function xOf(name: string | number, side: 'from' | 'to'): number | undefined {
  const i = names.value.indexOf(String(name))
  return i === -1 ? undefined : centre(i) + (side === 'from' ? -0.5 : 0.5) * band.value
}
const front = computed(() => ({ ...plot.value, top: horizontal.value && hasTarget.value ? 4 : plot.value.top }))
const goal = computed(() => hasTarget.value
  ? { at: toValue.value(props.target!), label: props.targetLabel, value: show(props.target!) }
  : null)
/** The boxes, their dots and their outliers: the name of the target stays off them. */
const inWay = computed(() => goal.value && !horizontal.value
  ? marks.value.flatMap(({ i, s, low, high, q1, q3, middle }) => {
      const { thickness, lane } = groups.value
      const [left, right] = [middle - thickness / 2, middle - thickness / 2 + (props.points ? lane : thickness)]
      const rings = dots.value[i]![s]!.outliers.map(toValue.value).map(y => ({ left: middle - 5, right: middle + 5, top: y - 5, bottom: y + 5 }))
      const whiskers = props.points ? [] : [{ left: middle - 2, right: middle + 2, top: high, bottom: low }, ...[low, high].map(y => ({ left, right, top: y - 2, bottom: y + 2 }))]
      return [{ left, right, top: props.points ? high : q3, bottom: props.points ? low : q1 }, ...whiskers, ...rings]
    })
  : [])
/** A note points at the highest thing that is drawn: the last outlier, or else the whisker. */
const notePlaces = computed(() => horizontal.value
  ? []
  : props.notes.flatMap((note) => {
      const i = names.value.indexOf(note.at)
      const s = Math.max(0, props.series.findIndex(one => one.key === note.series))
      const mark = marks.value.find(one => one.i === i && one.s === s)
      if (!mark) return []
      const last = dots.value[i]![s]!.outliers.at(-1)
      return [{ x: mark.middle, y: Math.min(mark.high, last === undefined ? mark.high : toValue.value(last)), text: note.text, color: mark.color }]
    }))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
    class="remco-box-plot-chart" :label :height :table :tip :locate :count="count * perGroup" :duration :start :loading placeholder="bars"
    :legend="legend && kinds.length > 1 ? legendItems : []"
  >
    <!-- Groups that slide in when the data gets longer. -->
    <clipPath :id="clip">
      <rect v-if="horizontal" :x="0" :y="layout.top" :width :height="layout.bottom - layout.top" />
      <rect v-else :x="layout.left" :y="0" :width="Math.max(0, layout.right - layout.left)" :height />
    </clipPath>
    <ChartBehind v-bind="plot" :background :bands :to-y="toValue" :x-of="xOf" />
    <ChartAxes
      :lines="gridLines"
      :left="layout.left" :right="layout.right" :top="layout.top" :bottom="layout.bottom"
      :x="horizontal ? ticks : []" :y="horizontal ? [] : ticks" :grid="grid ? (horizontal ? 'x' : 'y') : 'none'"
    />
    <template v-if="zeroAt !== null">
      <line v-if="horizontal" class="zero" :x1="zeroAt" :x2="zeroAt" :y1="layout.top" :y2="layout.bottom" />
      <line v-else class="zero" :x1="layout.left" :x2="layout.right" :y1="zeroAt" :y2="zeroAt" />
    </template>
    <g :clip-path="gliding ? `url(#${clip})` : undefined">
      <g v-for="mark in marks" :key="mark.key" class="box" :class="{ 'is-dimmed': isDimmed(mark.i, mark.s) }">
        <path v-if="mark.whiskers" class="whiskers" :d="mark.whiskers" :stroke="mark.color" />
        <path v-if="mark.body" class="body-shape" :d="mark.body" :fill="mark.color" :fill-opacity="fillOf(mark.s)" :stroke="mark.color" />
        <path v-if="mark.points" class="points" :d="mark.points" :stroke="mark.color" :stroke-width="mark.dot" />
        <path class="median" :d="mark.line" />
        <path v-if="mark.mean" class="mean" :d="mark.mean" />
        <path v-if="mark.outliers" class="outliers" :d="mark.outliers" :stroke="mark.color" :opacity="mark.landing" />
      </g>
    </g>
    <text
      v-for="name in nameLabels" :key="name.key" class="name"
      :x="name.x" :y="name.y" dy="0.35em" :text-anchor="horizontal ? 'end' : 'middle'"
    >{{ name.text }}</text>
    <ChartFront v-bind="front" :notes="notePlaces" :goal :marks="inWay" :ready="progress === 1" />
  </ChartFrame>
</template>

<style scoped>
.box {
  transition: opacity 0.35s ease;
}

.box.is-dimmed {
  opacity: 0.3;
}

.whiskers,
.body-shape,
.outliers {
  stroke-width: 1.5;
  stroke-linejoin: round;
}

.whiskers,
.median,
.points,
.outliers {
  fill: none;
  stroke-linecap: round;
}

.points {
  stroke-opacity: 0.6;
}

.median {
  stroke: currentcolor;
  stroke-width: 2.5;
  stroke-linecap: butt;
}

.mean {
  fill: var(--remco-chart-surface, Canvas);
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-linejoin: round;
}

.zero {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  shape-rendering: crispedges;
}

.name {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
}

@media (prefers-reduced-motion: reduce) {
  .box {
    transition: none;
  }
}
</style>
