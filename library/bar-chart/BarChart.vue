<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartFill from '../_shared/ChartFill.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import { enter, formatCompact, formatNumber, labelWidth, linear, niceScale, pickLabels } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { changeText, trendOf } from '../_shared/chartExtras'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { useSmooth } from '../_shared/useSmooth'
import { barPath, widest, wrapName } from './bars'

const props = withDefaults(defineProps<{
  /** One object per group of bars, such as { month: 'Jan', visitors: 120 }. null leaves the place empty. */
  data: Array<Record<string, string | number | null>>
  /** The key with the name of each group. */
  x: string
  series: Array<{ key: string, label?: string, color?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  direction?: 'vertical' | 'horizontal'
  /** Puts the series on top of each other instead of side by side. */
  stack?: boolean
  /** Shows the value at the end of each bar. Only with one series. */
  values?: boolean
  thickness?: number
  radius?: number
  /** solid, slanted stripes, or small squares that get fewer towards zero. */
  fill?: 'solid' | 'pattern' | 'dither'
  /** A dashed line at this value. */
  target?: number
  targetLabel?: string
  /** How many of the last groups are an expectation. They get stripes. */
  forecast?: number
  forecastLabel?: string
  /** A straight dashed line per series that shows where it is going. For standing bars that are not stacked. */
  trend?: boolean
  /** For standing bars. */
  notes?: ChartNote[]
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  /** Compare two groups by dragging over the chart. */
  select?: boolean
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  height: 320, direction: 'vertical', stack: false, values: false, thickness: 24, radius: 4,
  fill: 'solid', target: undefined, targetLabel: 'Target', forecast: 0, forecastLabel: 'Forecast', trend: false, notes: () => [], bands: () => [], background: 'none',
  grid: true, gridLines: 'solid', select: false, loading: false, legend: true, duration: 1.2, start: 85, format: undefined,
})

const LINE = 15 // the height of a line of text
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
/** The two points someone compares. */
const range = ref<[number, number] | null>(null)
watch(() => props.data.length, () => { range.value = null }, { flush: 'sync' })
const clip = useId()

const horizontal = computed(() => props.direction === 'horizontal')
const names = computed(() => props.data.map(row => String(row[props.x] ?? '')))
const bars = computed(() => props.series.map((bar, i) => ({ ...bar, label: bar.label ?? bar.key, color: chartColor(i, bar.color) })))
const count = computed(() => props.data.length)

const numbers = computed(() => props.data.map(row => props.series.map(({ key }) => {
  const value = row[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN
})))
/** From where to where each bar runs, and whether it is the last one on its side of zero. */
const spans = computed(() => {
  // A zero waits on the side where the rest of its series is, so it grows from there later.
  const mostlyDown = props.series.map((_, s) => numbers.value.some(row => row[s]! < 0) && !numbers.value.some(row => row[s]! > 0))
  return numbers.value.map(row => spansOf(row, mostlyDown))
})
function spansOf(row: number[], mostlyDown: boolean[]) {
  if (!props.stack) return row.map(value => ({ from: 0, to: value, first: true, last: true }))
  const sum = { up: 0, down: 0 }
  return row.map((value, i) => {
    const side = value < 0 || (value === 0 && mostlyDown[i]) ? 'down' : 'up'
    const from = sum[side]
    if (Number.isFinite(value)) sum[side] += value
    const beyond = row.slice(i + 1).some(other => side === 'up' ? other > 0 : other < 0)
    return { from, to: Number.isFinite(value) ? sum[side] : Number.NaN, first: from === 0, last: !beyond }
  })
}
const reach = computed(() => {
  const ends = [...spans.value.flat().map(span => span.to), props.target ?? Number.NaN].filter(Number.isFinite)
  return { min: ends.reduce((a, b) => Math.min(a, b), 0), max: ends.reduce((a, b) => Math.max(a, b), 0) }
})
const nice = computed(() => niceScale(reach.value.min, reach.value.max))

const showEnd = (value: number) => Number.isFinite(value) ? (props.format ?? formatCompact)(value) : '–'
const endWidth = computed(() => widest(numbers.value.flat().map(showEnd)))
const ends = computed(() => {
  if (!props.values || props.series.length !== 1 || count.value === 0) return false
  // When they don't all fit, the scale is clearer than half of the values.
  return horizontal.value
    ? props.height - 20 >= count.value * LINE && endWidth.value < width.value * 0.3
    : width.value - 4 >= count.value * (endWidth.value + 4)
})
const scale = computed(() => ends.value && reach.value.min !== reach.value.max ? { ...reach.value, ticks: [] } : { ...nice.value, ticks: ends.value ? [] : nice.value.ticks })
const tickWidth = computed(() => labelWidth(scale.value.ticks.map(formatCompact)))

const hasTarget = computed(() => typeof props.target === 'number' && Number.isFinite(props.target) && count.value > 0)
// The plot and the names beside or below it. All from the final numbers, so nothing shakes during a glide.
const layout = computed(() => {
  const below = reach.value.min < 0
  const groups = Math.max(1, count.value)
  if (horizontal.value) {
    // Room above the bars for the name of the target.
    const top = hasTarget.value ? 24 : 4
    const bottom = props.height - (ends.value ? 4 : 34)
    const band = (bottom - top) / groups
    const most = Math.min(3, Math.max(1, Math.floor(band / LINE)))
    const labels = pickLabels(count.value, bottom - top, LINE).map(i => ({ i, lines: wrapName(names.value[i]!, width.value * 0.38, most) }))
    const side = ends.value ? endWidth.value + 8 : 0
    const left = widest(labels.flatMap(label => label.lines)) + 14 + (below ? side : 0)
    return { left, right: width.value - Math.max(side, tickWidth.value / 2, 4), top, bottom, band, labels, namesAt: left - (below ? side : 0) - 14 }
  }
  const left = ends.value ? 0 : tickWidth.value + 14
  const right = width.value - (ends.value ? 0 : 4)
  const band = (right - left) / groups
  let labels = names.value.map((name, i) => ({ i, lines: wrapName(name, band - 4, 3) }))
  if (labels.some(({ i, lines }) => lines.join(' ') !== names.value[i]!.trim().split(/\s+/).join(' '))) {
    // Too narrow for every name: show some of them, each on one line.
    const short = names.value.map(name => wrapName(name, 110, 1))
    labels = pickLabels(count.value, right - left, widest(short.flat()) + 14).map(i => ({ i, lines: short[i]! }))
  }
  const rows = labels.reduce((most, label) => Math.max(most, label.lines.length), 1)
  const bottom = props.height - 34 - (rows - 1) * LINE - (ends.value && below ? 20 : 0)
  return { left, right, top: ends.value ? 22 : 10, bottom, band, labels, namesAt: props.height - 12 - (rows - 1) * LINE }
})

const HEAD = 4
// First the scale and the number of groups and lanes, then three numbers per bar.
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, Math.max(1, count.value), props.stack ? 1 : Math.max(1, props.series.length),
  ...spans.value.flatMap(row => row.flatMap((span, s) => [span.from, span.to, props.stack ? 0 : s])),
])
const toValue = computed(() => {
  const { left, right, top, bottom } = layout.value
  return linear([smooth.value[0]!, smooth.value[1]!], horizontal.value ? [left, right] : [bottom, top])
})
const across = computed(() => horizontal.value ? { from: layout.value.top, to: layout.value.bottom } : { from: layout.value.left, to: layout.value.right })
const groups = computed(() => {
  const band = (across.value.to - across.value.from) / smooth.value[2]!
  const lanes = smooth.value[3]!
  const room = band - Math.min(Math.max(2, band * 0.28), band * 0.35)
  const gap = Math.min(2, room / lanes * 0.3)
  const thickness = Math.max(0.5, Math.min(props.thickness, (room - gap * (lanes - 1)) / lanes))
  return { band, gap, thickness, size: thickness * lanes + gap * (lanes - 1) }
})
const gliding = computed(() => smooth.value[2] !== Math.max(1, count.value))
const centre = (i: number) => across.value.from + (i + 0.5) * groups.value.band

const marks = computed(() => {
  const { thickness, gap, size } = groups.value
  const perRow = props.series.length
  const zero = toValue.value(0)
  const away = horizontal.value ? 1 : -1
  return spans.value.flatMap((row, i) => row.map((span, s) => {
    const bothSides = props.stack && row.some(other => other.to > 0) && row.some(other => other.to < 0)
    const at = HEAD + (i * perRow + s) * 3
    const [from, to, lane] = [smooth.value[at]!, smooth.value[at + 1]!, smooth.value[at + 2]!]
    if (!Number.isFinite(to)) return { key: `${i}-${s}`, i, s, d: '', end: zero, value: Number.NaN, middle: centre(i) }
    // One after another. A stack grows as one.
    const grown = progress.value >= 1 ? 1 : props.stack ? enter(progress.value, i, count.value, 0.45) : enter(progress.value, i * perRow + s, count.value * perRow, 0.45)
    const end = zero + (toValue.value(to) - zero) * grown
    let base = zero + (toValue.value(from) - zero) * grown
    // Real empty space between the parts of a stack.
    const space = span.first ? (bothSides ? 1 : 0) : 2
    base += Math.sign(end - base) * Math.min(space, Math.abs(end - base) / 2)
    const side = centre(i) - size / 2 + lane * (thickness + gap)
    return {
      key: `${i}-${s}`, i, s, end, value: to * grown, middle: side + thickness / 2, down: (end - zero) * away < 0 || span.to < 0,
      d: barPath({ from: base, to: end, side, thickness, radius: span.last ? props.radius : 0, horizontal: horizontal.value }),
    }
  }))
})

/** While it counts, a value has as many decimals as the final one. */
function counting(value: number, final: number): string {
  const decimals = Math.min(6, String(final).split('.')[1]?.length ?? 0)
  return showEnd(Number.isFinite(final) ? Number(value.toFixed(decimals)) : Number.NaN)
}
const endLabels = computed(() => ends.value
  ? marks.value.map(({ key, i, end, value, middle, down }) => ({
      key, i, text: counting(value, numbers.value[i]![0]!),
      x: horizontal.value ? end + (down ? -8 : 8) : middle,
      y: horizontal.value ? middle : end + (down ? 14 : -10),
      anchor: horizontal.value ? (down ? 'end' : 'start') : 'middle',
    }))
  : [])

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
const ticks = computed(() => {
  const all = scale.value.ticks
  // Labels below the plot need room beside each other. Skips some, never zero.
  const space = (layout.value.right - layout.value.left) / Math.max(1, all.length - 1)
  const step = horizontal.value ? Math.max(1, Math.ceil((tickWidth.value + 8) / space)) : 1
  return all.filter((_, i) => (i - all.indexOf(0)) % step === 0).map(value => ({ at: toValue.value(value), label: formatCompact(value) }))
    // During a glide the new scale starts outside the plot. Don't draw over the names.
    .filter(({ at }) => horizontal.value ? at > layout.value.left - 1 && at < layout.value.right + 1 : at > layout.value.top - 1 && at < layout.value.bottom + 1)
})
const zeroAt = computed(() => toValue.value(0))

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
function locate(x: number, y: number): number | null {
  if (count.value === 0) return null
  const { left, top, band } = layout.value
  return Math.max(0, Math.min(count.value - 1, Math.floor((horizontal.value ? y - top : x - left) / band)))
}
const isForecast = (i: number) => i >= count.value - Math.min(count.value - 1, Math.round(props.forecast))
const tip = computed(() => {
  const i = range.value ? range.value[1] : active.value
  if (i === null || !props.data[i]) return null
  // Comparing: what changed between the two groups, from first to last.
  const [from, to] = range.value ? [Math.min(...range.value), Math.max(...range.value)] : [i, i]
  const title = range.value ? `${names.value[from]} – ${names.value[to]}` : isForecast(i) ? `${names.value[i]} · ${props.forecastLabel}` : names.value[i]
  const rows = bars.value.map((bar, s) => ({
    label: bar.label, color: bar.color,
    value: range.value ? changeText(numbers.value[from]![s]!, numbers.value[to]![s]!, props.format ?? formatNumber) : show(numbers.value[i]![s]!),
  }))
  const own = marks.value.filter(mark => mark.i === i).map(mark => mark.end)
  const middle = centre(i)
  const half = groups.value.size / 2
  if (horizontal.value) {
    // Below the bars in the upper half and above them in the lower half, so they stay visible.
    const about = 46 + rows.length * 19
    const edge = middle > props.height / 2 ? middle - half - 6 - about : middle + half + 6
    const y = about < props.height * 0.7 ? edge / (1 - about / props.height) : middle
    return { x: Math.max(zeroAt.value, ...own), y: Math.max(0, Math.min(props.height, y)), title, rows }
  }
  // Beside the group. The tooltip opens towards the middle of the chart.
  const x = middle > width.value / 2 ? Math.max(width.value / 2 + 0.1, middle - half) : Math.min(width.value / 2, middle + half)
  return { x, y: Math.min(zeroAt.value, ...own), title, rows }
})
const table = computed(() => ({
  columns: [props.x, ...bars.value.map(bar => bar.label)],
  rows: numbers.value.map((row, i) => [names.value[i]!, ...row.map(show)]),
}))
const isDimmed = (i: number, s: number) => focused.value !== null ? focused.value !== s : range.value ? i < Math.min(...range.value) || i > Math.max(...range.value) : active.value !== null && active.value !== i

// --- What goes behind and in front of the bars ---------------------------------
const plot = computed(() => ({ left: layout.value.left, right: layout.value.right, top: layout.value.top, bottom: layout.value.bottom, horizontal: horizontal.value }))
function xOf(name: string | number, side: 'from' | 'to'): number | undefined {
  const i = names.value.indexOf(String(name))
  return i === -1 ? undefined : centre(i) + (side === 'from' ? -0.5 : 0.5) * groups.value.band
}
const front = computed(() => ({ ...plot.value, top: horizontal.value && hasTarget.value ? 4 : plot.value.top }))
const goal = computed(() => hasTarget.value
  ? { at: toValue.value(props.target!), label: props.targetLabel, value: showEnd(props.target!) }
  : null)
/** The bars and their numbers: the name of the target stays off them. */
const inWay = computed(() => goal.value && !horizontal.value
  ? marks.value.filter(mark => Number.isFinite(mark.value)).map(({ middle, end, down }) => {
      const half = Math.max(groups.value.thickness, ends.value ? endWidth.value : 0) / 2
      const number = ends.value ? 20 : 0
      return { left: middle - half, right: middle + half, top: Math.min(zeroAt.value, end - (down ? 0 : number)), bottom: Math.max(zeroAt.value, end + (down ? number : 0)) }
    })
  : [])
const trends = computed(() => props.trend && !horizontal.value && !props.stack
  ? bars.value.flatMap((bar, s) => {
      const trend = trendOf(numbers.value.map(row => row[s]!), 0.5)
      return trend ? [{ from: toValue.value(trend.from), to: toValue.value(trend.to), color: bar.color, dimmed: focused.value !== null && focused.value !== s }] : []
    })
  : [])
const notePlaces = computed(() => horizontal.value
  ? []
  : props.notes.flatMap((note) => {
      const i = names.value.indexOf(note.at)
      const s = Math.max(0, props.series.findIndex(bar => bar.key === note.series))
      const mark = marks.value[i * props.series.length + s]
      return i === -1 || !mark ? [] : [{ x: mark.middle, y: mark.end, text: note.text, color: bars.value[s]!.color }]
    }))
const rangePlaces = computed<[number, number] | null>(() => {
  if (!range.value) return null
  const [from, to] = [Math.min(...range.value), Math.max(...range.value)]
  return [centre(from) - groups.value.band / 2, centre(to) + groups.value.band / 2]
})
/** Squares only get fewer towards zero when all bars stand on it. */
const evenly = computed(() => horizontal.value || reach.value.min < 0)
const paintOf = (i: number, s: number) => isForecast(i) ? `url(#${clip}-later-${s})` : props.fill === 'solid' ? bars.value[s]!.color : `url(#${clip}-paint-${s})`
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused" v-model:range="range"
    class="remco-bar-chart" :label :height :table :tip :locate :count :duration :start :select :loading placeholder="bars"
    :legend="legend && bars.length > 1 ? bars.map(bar => ({ label: bar.label, color: bar.color })) : []"
  >
    <defs>
      <template v-for="(bar, s) in bars" :key="bar.key">
        <ChartFill v-if="fill !== 'solid'" :id="`${clip}-paint-${s}`" :kind="fill" :color="bar.color" :top="layout.top" :bottom="layout.bottom" :from="evenly ? 0.6 : 0.95" :to="evenly ? 0.6 : 0.2" />
        <ChartFill v-if="forecast > 0" :id="`${clip}-later-${s}`" kind="pattern" :color="bar.color" />
      </template>
      <!-- Groups that slide in when the data gets longer. -->
      <clipPath :id="clip">
        <rect v-if="horizontal" :x="0" :y="layout.top" :width :height="layout.bottom - layout.top" />
        <rect v-else :x="layout.left" :y="0" :width="Math.max(0, layout.right - layout.left)" :height />
      </clipPath>
    </defs>
    <ChartBehind v-bind="plot" :background :bands :to-y="toValue" :x-of="xOf" />
    <ChartAxes
      :lines="gridLines"
      :left="layout.left" :right="layout.right" :top="layout.top" :bottom="layout.bottom"
      :x="horizontal ? ticks : []" :y="horizontal ? [] : ticks" :grid="grid ? (horizontal ? 'x' : 'y') : 'none'"
    />
    <g :clip-path="gliding ? `url(#${clip})` : undefined">
      <path
        v-for="mark in marks" :key="mark.key" class="bar" :class="{ 'is-dimmed': isDimmed(mark.i, mark.s) }"
        :d="mark.d" :fill="paintOf(mark.i, mark.s)"
      />
      <text
        v-for="end in endLabels" :key="end.key" class="end" :class="{ 'is-dimmed': isDimmed(end.i, 0) }"
        :x="end.x" :y="end.y" dy="0.35em" :text-anchor="end.anchor"
      >{{ end.text }}</text>
    </g>
    <line v-if="horizontal" class="zero" :x1="zeroAt" :x2="zeroAt" :y1="layout.top" :y2="layout.bottom" />
    <line v-else class="zero" :x1="layout.left" :x2="layout.right" :y1="zeroAt" :y2="zeroAt" />
    <text
      v-for="name in nameLabels" :key="name.key" class="name"
      :x="name.x" :y="name.y" dy="0.35em" :text-anchor="horizontal ? 'end' : 'middle'"
    >{{ name.text }}</text>
    <ChartFront v-bind="front" :trends :notes="notePlaces" :goal :marks="inWay" :range="rangePlaces" :ready="progress === 1" />
  </ChartFrame>
</template>

<style scoped>
.bar,
.end {
  transition: opacity 0.35s ease;
}

.is-dimmed {
  opacity: 0.3;
}

.zero {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  shape-rendering: crispedges;
}

.name,
.end {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.end {
  fill: currentcolor;
  font-weight: 600;
}
</style>
