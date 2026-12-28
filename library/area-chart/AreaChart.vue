<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartBrush from '../_shared/ChartBrush.vue'
import ChartFill from '../_shared/ChartFill.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import ChartHover from '../_shared/ChartHover.vue'
import { formatCompact, formatNumber, labelWidth, linear, nearest, niceScale, pickLabels } from '../_shared/chart'
import type { ChartCurve, ChartGridLines, ChartTick } from '../_shared/chart'
import { changeText, trendOf } from '../_shared/chartExtras'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'
import { stackLayers } from './stack'

const props = withDefaults(defineProps<{
  /** One object per point, such as { month: 'Jan', visitors: 120 }. null is a missing value. */
  data: Array<Record<string, string | number | null>>
  /** The key with the text for below the chart. */
  x: string
  /** The areas to draw. When stacked, the first one is at the bottom. */
  series: Array<{ key: string, label?: string, color?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  stack?: 'none' | 'stacked' | 'percent'
  fill?: 'fade' | 'flat' | 'solid' | 'pattern' | 'dither'
  /** Pixels between stacked areas. */
  gap?: number
  /** A line along the top of every area. */
  line?: boolean
  height?: number
  curve?: ChartCurve
  /** How many of the last points are an expectation. They get stripes and a dashed line. */
  forecast?: number
  forecastLabel?: string
  /** Shows the numbers at the points, where they fit. */
  values?: boolean
  /** A straight dashed line per series that shows where it is going. Not for stacked areas. */
  trend?: boolean
  notes?: ChartNote[]
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  /** Compare two points by dragging over the chart. */
  select?: boolean
  /** A strip below the chart to zoom in with. */
  brush?: boolean
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  stack: 'stacked', fill: 'fade', gap: 2, line: true, height: 320, curve: 'smooth',
  forecast: 0, forecastLabel: 'Forecast', values: false, trend: false, notes: () => [], bands: () => [], background: 'none',
  grid: true, gridLines: 'solid', select: false, brush: false, loading: false, legend: true, duration: 1.6, start: 85, format: undefined,
})

const id = useId()
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
/** The two points someone compares. */
const range = ref<[number, number] | null>(null)
/** What the strip below the chart shows: the first and last row. */
const zoom = ref<[number, number]>([0, Math.max(0, props.data.length - 1)])
const zooming = ref(false)
watch(() => props.data.length, (count) => { zoom.value = [0, Math.max(0, count - 1)] })
// Other points in sight: what someone compared is gone. At once, before anything is drawn with it.
watch([zoom, () => props.data.length], () => { range.value = null }, { flush: 'sync' })
const rows = computed(() => props.brush && !props.loading ? props.data.slice(zoom.value[0], zoom.value[1] + 1) : props.data)

const names = computed(() => rows.value.map(row => String(row[props.x] ?? '')))
const areas = computed(() => props.series.map((area, i) => ({ ...area, label: area.label ?? area.key, color: chartColor(i, area.color) })))
const stacked = computed(() => props.stack !== 'none' && props.series.length > 1)
const percent = computed(() => props.stack === 'percent')

// Per row, the value of every series. NaN is a missing value.
const numbers = computed(() => rows.value.map(row => props.series.map(({ key }) => {
  const value = row[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN
})))
const sum = (list: number[]) => list.reduce((total, value) => Number.isFinite(value) ? total + value : total, 0)
// A series that is mostly negative is piled up below zero.
const down = computed(() => props.series.map((_, s) => sum(numbers.value.map(row => row[s]!)) < 0))
/** What is drawn: the values, or their share of the row in %. */
const amounts = computed(() => numbers.value.map((row) => {
  if (!percent.value && !stacked.value) return row
  const whole = sum(row.map(Math.abs))
  // There are no shares of nothing, so that is a gap. So is a row without any value.
  if (row.every(Number.isNaN) || (percent.value && whole === 0)) return row.map(() => Number.NaN)
  return row.map(value => Number.isNaN(value) ? 0 : percent.value ? value / whole * 100 : value)
}))
const scale = computed(() => {
  let [min, max] = [0, 0]
  for (const row of amounts.value) {
    const pile = { up: 0, down: 0 }
    row.forEach((amount, s) => {
      if (Number.isNaN(amount)) return
      const side = down.value[s] ? 'down' : 'up'
      pile[side] = stacked.value ? pile[side] + amount : amount
      min = Math.min(min, pile[side])
      max = Math.max(max, pile[side])
    })
  }
  if (!percent.value) return niceScale(min, max)
  if (min === 0 && max === 0) max = 100
  // Without the rounding, 33.3 + 33.3 + 33.4 can end just above 100.
  return niceScale(Number(min.toFixed(6)), Number(max.toFixed(6)), 4)
})
const span = computed(() => scale.value.max - scale.value.min)
// Parts of the plot height instead of values, so 4,000 visitors glide just as well to 38%.
const smooth = useSmooth(() => [stacked.value ? 1 : 0, -scale.value.min / span.value, ...amounts.value.flat().map(amount => amount / span.value)], () => zooming.value ? 0 : 0.7)

const box = computed(() => ({
  left: labelWidth(scale.value.ticks.map(tickText)) + (percent.value ? 18 : 14), right: width.value - 12, top: 10, bottom: props.height - 34,
}))
const last = computed(() => Math.max(0, rows.value.length - 1))
const toX = computed(() => linear([0, last.value], [box.value.left, box.value.right]))
const xs = computed(() => rows.value.map((_, i) => toX.value(i)))

/** The entrance is a swell that runs from left to right: 0.5 of the time to get there, the rest to rise. */
const swell = computed(() => 1 - (1 - progress.value) ** 1.5)
function risen(i: number, s: number): number {
  if (progress.value >= 1) return 1
  const wait = 0.5 * i / Math.max(1, last.value) + 0.12 * s / Math.max(1, props.series.length - 1)
  const t = Math.min(1, Math.max(0, (swell.value - wait) / 0.38))
  return t * t * (3 - 2 * t)
}
const uncovered = computed(() => Math.min(1, swell.value / 0.5) * (box.value.right - box.value.left))

const layers = computed(() => {
  const { top, bottom } = box.value
  const tall = bottom - top
  const [together, zero, ...parts] = smooth.value
  const count = props.series.length
  const heights = areas.value.map((_, s) => rows.value.map((_, i) => parts[i * count + s]! * tall * risen(i, s)))
  const zeroY = bottom - zero! * tall
  return stackLayers(xs.value, heights, zeroY, down.value, props.curve, together!).map((layer, s) => {
    const known = layer.far.filter(Number.isFinite)
    const base = stacked.value ? layer.base.filter(Number.isFinite) : [zeroY]
    const from = Math.min(...known, ...base)
    const to = Math.max(...known, ...base)
    const stops: Array<[number, 'high' | 'low']> = stacked.value
      ? (down.value[s] ? [[0, 'low'], [1, 'high']] : [[0, 'high'], [1, 'low']])
      // Strong at the values and faint at zero, also when an area goes below it.
      : [[0, 'high'], [to > from ? (zeroY - from) / (to - from) : 1, 'low'], [1, to > zeroY + 0.5 ? 'high' : 'low']]
    return {
      ...layer, from: Number.isFinite(from) ? from : top, to: Number.isFinite(to) ? to : bottom, stops,
      cut: stacked.value && down.value.indexOf(down.value[s]!) < s ? `url(#${id}-cut-${s})` : undefined,
    }
  })
})
// Half of this is above the edge: half the line, then the empty space.
const cutWidth = computed(() => Math.max(0, props.gap) * 2 + (props.line ? 2 : 0))

function tickText(value: number): string {
  return percent.value ? `${formatNumber(value)}%` : formatCompact(value)
}
const shorten = (name: string) => name.length > 16 ? `${name.slice(0, 15).trimEnd()}…` : name
const xTicks = computed(() => {
  const short = names.value.map(shorten)
  const ticks: ChartTick[] = []
  let end = -Infinity
  for (const i of pickLabels(short.length, box.value.right - box.value.left, labelWidth(short) + 20)) {
    // The outer labels move inwards when they would stick out.
    const half = labelWidth([short[i]!]) / 2
    const at = Math.max(half, Math.min(width.value - half, xs.value[i]!))
    if (at - half < end + 8) continue
    ticks.push({ at, label: short[i]! })
    end = at + half
  }
  return ticks
})
const toY = computed(() => linear([scale.value.min, scale.value.max], [box.value.bottom, box.value.top]))
const yTicks = computed(() => scale.value.ticks.map(value => ({ at: toY.value(value), label: tickText(value) })))

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
function valueText(i: number, s: number): string {
  const value = numbers.value[i]![s]!
  const share = amounts.value[i]![s]!
  if (!percent.value || Number.isNaN(value) || Number.isNaN(share)) return show(value)
  const size = Math.abs(share)
  return `${size > 0 && size < 1 ? '<1' : formatNumber(Math.round(size))}% · ${show(value)}`
}
const totalText = (i: number) => show(numbers.value[i]!.every(Number.isNaN) ? Number.NaN : Number(sum(numbers.value[i]!).toPrecision(12)))
const locate = (x: number) => nearest(xs.value, x)

/** Where the expectation begins, in pixels. */
const forecastFrom = computed(() => {
  // Zoomed in, some of those points can be out of sight.
  const hidden = props.brush ? props.data.length - 1 - zoom.value[1] : 0
  const count = Math.min(Math.round(props.forecast) - hidden, rows.value.length - 1)
  return count > 0 ? xs.value[rows.value.length - 1 - count]! : null
})
const isForecast = (i: number) => forecastFrom.value !== null && xs.value[i]! > forecastFrom.value + 0.5

const tip = computed(() => {
  const i = active.value
  if (range.value) {
    // Comparing: what changed between the two points, from left to right.
    const [from, to] = [...range.value].sort((a, b) => a - b) as [number, number]
    if (!rows.value[to]) return null
    const change = (a: number, b: number) => changeText(a, b, props.format ?? formatNumber)
    const texts: Array<{ label: string, value: string, color?: string }> = areas.value.map((area, s) => ({ label: area.label, color: area.color, value: change(numbers.value[from]![s]!, numbers.value[to]![s]!) }))
    if (stacked.value) texts.reverse().push({ label: 'Total', value: change(sum(numbers.value[from]!), sum(numbers.value[to]!)) })
    const ends = layers.value.flatMap(layer => [layer.far[from]!, layer.far[to]!]).filter(Number.isFinite)
    return { x: xs.value[range.value[1]]!, y: Math.min(box.value.bottom, ...ends), title: `${names.value[from]} – ${names.value[to]}`, rows: texts }
  }
  if (i === null || !rows.value[i]) return null
  const ys = layers.value.map(layer => layer.far[i]!).filter(Number.isFinite)
  const texts: Array<{ label: string, value: string, color?: string }> = areas.value.map((area, s) => ({ label: area.label, color: area.color, value: valueText(i, s) }))
  // In the order you see them: the top area first.
  if (stacked.value) texts.reverse().push({ label: 'Total', value: totalText(i) })
  return { x: xs.value[i]!, y: ys.length > 0 ? Math.min(...ys) : box.value.top, title: isForecast(i) ? `${names.value[i]} · ${props.forecastLabel}` : names.value[i], rows: texts }
})
const dots = computed(() => {
  const at = (i: number, s: number) => ({ i, s, x: xs.value[i]!, y: layers.value[s]!.far[i]!, color: areas.value[s]!.color })
  return layers.value.flatMap((layer, s) => layer.alone.map(i => at(i, s))).filter(dot => Number.isFinite(dot.y) && hasEdge(dot.i, dot.s))
})
/** A stacked area without a value has no edge of its own to point at. */
const hasEdge = (i: number, s: number) => !(stacked.value && layers.value[s]!.base[i] === layers.value[s]!.far[i])
const edges = computed(() => {
  const i = active.value
  if (i === null) return []
  return layers.value.map((layer, s) => ({
    points: xs.value.map((x, j) => ({ x, y: layer.far[j]! })), color: areas.value[s]!.color, dimmed: focused.value !== null && focused.value !== s,
    d: props.line && progress.value === 1 ? layer.line : undefined, mask: layer.cut, dot: hasEdge(i, s) && !layer.alone.includes(i),
  }))
})

const xOf = (name: string | number) => xs.value[names.value.indexOf(String(name))]
const trends = computed(() => props.trend && !stacked.value
  ? areas.value.flatMap((area, s) => {
      const trend = trendOf(amounts.value.map(row => row[s]!))
      return trend ? [{ from: toY.value(trend.from), to: toY.value(trend.to), color: area.color, dimmed: focused.value !== null && focused.value !== s }] : []
    })
  : [])
const valueLabels = computed(() => props.values && progress.value === 1
  ? layers.value.map((layer, s) => ({
      // In the middle of its own area when they are stacked, if that is thick enough.
      points: xs.value.map((x, i) => {
        const [far, base] = [layer.far[i]!, layer.base[i]!]
        return { x, y: !stacked.value ? far : Math.abs(far - base) >= 20 ? (far + base) / 2 : Number.NaN }
      }),
      texts: rows.value.map((_, i) => percent.value ? `${formatNumber(Math.round(Math.abs(amounts.value[i]![s]!)))}%` : show(numbers.value[i]![s]!)),
    }))
  : [])
const notePlaces = computed(() => props.notes.flatMap((note) => {
  const s = Math.max(0, props.series.findIndex(area => area.key === note.series))
  const i = names.value.indexOf(note.at)
  return i === -1 || !areas.value[s] ? [] : [{ x: xs.value[i]!, y: layers.value[s]!.far[i]!, text: note.text, color: areas.value[s]!.color }]
}))
const rangePlaces = computed<[number, number] | null>(() => range.value && [xs.value[range.value[0]]!, xs.value[range.value[1]]!])
const paintOf = (s: number) => props.fill === 'fade' ? `url(#${id}-fill-${s})` : props.fill === 'pattern' || props.fill === 'dither' ? `url(#${id}-paint-${s})` : areas.value[s]!.color
const table = computed(() => ({
  columns: [props.x, ...areas.value.map(area => area.label), ...(stacked.value ? ['Total'] : [])],
  rows: rows.value.map((_, i) => [names.value[i]!, ...areas.value.map((_, s) => valueText(i, s)), ...(stacked.value ? [totalText(i)] : [])]),
}))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused" v-model:range="range"
    class="remco-area-chart" :label :height :table :tip :locate :xs :count="rows.length" :duration :start :select :loading
    :legend="legend && areas.length > 1 ? areas.map(area => ({ label: area.label, color: area.color })) : []"
  >
    <defs>
      <template v-for="(layer, s) in layers" :key="s">
        <ChartFill v-if="fill === 'pattern' || fill === 'dither'" :id="`${id}-paint-${s}`" :kind="fill" :color="areas[s]!.color" :top="layer.from" :bottom="layer.to" :to="stacked ? 0.2 : 0.04" />
        <ChartFill v-if="forecastFrom !== null" :id="`${id}-later-${s}`" kind="pattern" :color="areas[s]!.color" />
        <linearGradient :id="`${id}-fill-${s}`" gradientUnits="userSpaceOnUse" x1="0" x2="0" :y1="layer.from" :y2="layer.to">
          <stop v-for="([offset, tone], i) in layer.stops" :key="i" :class="[tone, { 'is-stacked': stacked }]" :offset="offset" :stop-color="areas[s]!.color" />
        </linearGradient>
        <!-- Takes a strip out of the area, along the one it rests on. So the gap is really empty. -->
        <mask v-if="layer.cut" :id="`${id}-cut-${s}`" maskUnits="userSpaceOnUse" x="0" y="-10" :width :height="height + 20">
          <rect y="-10" :width :height="height + 20" fill="#fff" />
          <path :d="layer.under" fill="none" stroke="#000" :stroke-width="cutWidth" />
        </mask>
      </template>
      <clipPath v-if="progress < 1" :id="`${id}-uncover`">
        <rect class="uncover" :x="box.left" y="-10" :width="uncovered" :height="height + 20" />
      </clipPath>
      <template v-if="forecastFrom !== null">
        <clipPath :id="`${id}-known`"><rect x="0" y="-20" :width="forecastFrom" :height="height + 40" /></clipPath>
        <clipPath :id="`${id}-forecast`"><rect :x="forecastFrom" y="-20" :width="Math.max(0, width - forecastFrom)" :height="height + 40" /></clipPath>
      </template>
    </defs>
    <ChartBehind v-bind="box" :background :bands :to-y="toY" :x-of="xOf" />
    <ChartAxes v-bind="box" :tip :width :x="xTicks" :y="yTicks" :lines="gridLines" :grid="grid ? 'y' : 'none'" :baseline="toY(0)" />
    <g :class="[`is-${fill}`, { 'is-stacked': stacked }]" :clip-path="progress < 1 ? `url(#${id}-uncover)` : undefined">
      <!-- Once, or twice with a forecast: what is known and what is expected. -->
      <g v-for="part in (forecastFrom === null ? ['all'] : ['known', 'forecast'])" :key="part" :class="`is-${part}`" :clip-path="part === 'all' ? undefined : `url(#${id}-${part})`">
        <path
          v-for="(layer, s) in layers" :key="`area-${areas[s]!.key}`" class="area" :class="{ 'is-dimmed': focused !== null && focused !== s }"
          :d="layer.area" :fill="part === 'forecast' ? `url(#${id}-later-${s})` : paintOf(s)" :mask="layer.cut"
        />
        <template v-if="line">
          <path
            v-for="(layer, s) in layers" :key="`line-${areas[s]!.key}`" class="line" :class="{ 'is-calm': tip && progress === 1, 'is-dimmed': focused !== null && focused !== s }"
            :d="layer.line" :stroke="areas[s]!.color" :mask="layer.cut"
          />
        </template>
      </g>
    </g>
    <circle v-for="dot in dots" :key="`${dot.s}-${dot.i}`" class="dot" :class="{ 'is-dimmed': focused !== null && focused !== dot.s }" :cx="dot.x" :cy="dot.y" r="5" :fill="dot.color" />
    <ChartHover :top="box.top" :bottom="box.bottom" :width :label="tip?.title" :lines="edges" :curve :reach="Math.max(24, (box.right - box.left) / Math.max(1, last))" />
    <ChartFront v-bind="box" :trends :values="valueLabels" :inside="stacked" :notes="notePlaces" :range="rangePlaces" :ready="progress === 1" />
    <template v-if="brush && data.length > 2" #below>
      <ChartBrush
        v-model:range="zoom" v-model:dragging="zooming" :left="box.left" :right="width - box.right" :names="data.map(row => String(row[x] ?? ''))"
        :lines="areas.map(area => ({ color: area.color, values: data.map(row => typeof row[area.key] === 'number' ? Number(row[area.key]) : Number.NaN) }))"
      />
    </template>
  </ChartFrame>
</template>

<style scoped>
.area,
.line,
.dot {
  transition: opacity 0.35s ease;
}

.line {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
}

.high {
  stop-opacity: 0.32;
}

.low {
  stop-opacity: 0.02;
}

.high.is-stacked {
  stop-opacity: 0.62;
}

.low.is-stacked {
  stop-opacity: 0.12;
}

.is-flat .area {
  fill-opacity: 0.12;
}

.is-flat.is-stacked .area {
  fill-opacity: 0.4;
}

/* An expectation: the same colour, less certain. */
.is-forecast .area {
  fill-opacity: 0.55;
}

.is-forecast .line {
  stroke-dasharray: 5 6;
  stroke-linecap: round;
}

/* The part around the mouse stays bright. */
.line.is-calm {
  opacity: 0.5;
}

.area.is-dimmed,
.line.is-dimmed,
.dot.is-dimmed {
  opacity: 0.2;
}

.dot {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
}
</style>
