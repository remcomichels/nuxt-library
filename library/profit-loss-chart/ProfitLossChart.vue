<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartBrush from '../_shared/ChartBrush.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import ChartHover from '../_shared/ChartHover.vue'
import { easeOut, formatCompact, formatNumber, labelWidth, linear, linePath, nearest, niceScale, pickLabels } from '../_shared/chart'
import type { ChartCurve, ChartGridLines, ChartPoint } from '../_shared/chart'
import { changeText, trendOf } from '../_shared/chartExtras'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { useSmooth } from '../_shared/useSmooth'

const props = withDefaults(defineProps<{
  /** One object per point, such as { month: 'Jan', result: -120 }. null leaves a gap. */
  data: Array<Record<string, string | number | null>>
  /** The key with the text for below the chart. */
  x: string
  /** The key with the value. */
  y: string
  /** What the chart shows, for screen readers. */
  label: string
  /** The value where the colour changes. */
  base?: number
  above?: string
  below?: string
  peaks?: boolean
  area?: boolean
  height?: number
  curve?: ChartCurve
  /** Shows the numbers at the points, where they fit. They take the place of the words at the peaks. */
  values?: boolean
  /** How many of the last points are an expectation. They get a dashed line. */
  forecast?: number
  forecastLabel?: string
  /** A straight dashed line that shows where it is going. */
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
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  base: 0, above: 'Profit', below: 'Loss', peaks: true, area: true, height: 320, curve: 'natural',
  values: false, forecast: 0, forecastLabel: 'Forecast', trend: false, notes: () => [], bands: () => [], background: 'none',
  grid: true, gridLines: 'solid', select: false, brush: false, loading: false, duration: 1.6, start: 85, format: undefined,
})

const ABOVE = 'var(--remco-profit-loss-chart-above, var(--remco-chart-1, #338ced))'
const BELOW = 'var(--remco-profit-loss-chart-below, var(--remco-chart-2, #e76624))'
/** The line takes this part of the entrance, the fill rises behind it until the end. */
const DRAWING = 0.7

const id = useId()
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
/** The two points someone compares. */
const range = ref<[number, number] | null>(null)
/** What the strip below the chart shows: the first and last row. */
const zoom = ref<[number, number]>([0, Math.max(0, props.data.length - 1)])
const zooming = ref(false)
watch(() => props.data.length, (count) => { zoom.value = [0, Math.max(0, count - 1)] })
// Other points in sight: what someone compared is gone. At once, before anything is drawn with it.
watch([zoom, () => props.data.length], () => { range.value = null }, { flush: 'sync' })
const shown = computed(() => props.brush && !props.loading ? props.data.slice(zoom.value[0], zoom.value[1] + 1) : props.data)

const level = computed(() => Number.isFinite(props.base) ? props.base : 0)
const names = computed(() => shown.value.map(row => String(row[props.x] ?? '')))
const numbers = computed(() => shown.value.map((row) => {
  const value = row[props.y]
  return typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN
}))
const scale = computed(() => {
  const known = numbers.value.filter(Number.isFinite)
  const min = Math.min(level.value, ...known)
  const max = Math.max(level.value, ...known)
  // Everything on the base: keep it in the middle.
  const room = min === max ? Math.max(1, Math.abs(level.value) / 10) : 0
  return niceScale(min - room, max + room)
})
/** The labels at the highest and lowest point need 24 pixels outside the plot, or less when the scale leaves room. */
const rooms = computed(() => {
  const { min, max } = scale.value
  const known = numbers.value.filter(Number.isFinite)
  const [low, high] = [Math.min(...known), Math.max(...known)]
  const need = (visited: boolean, left: number) => props.peaks && visited ? Math.max(0, 24 - left / (max - min) * (props.height - 92)) : 0
  return [need(high > level.value, max - high), need(low < level.value, low - min)]
})
// Five numbers of the chart itself, then the values.
const FIRST = 5
const target = computed(() => [scale.value.min, scale.value.max, level.value, ...rooms.value, ...numbers.value])
const smooth = useSmooth(() => target.value, () => zooming.value ? 0 : 0.7)
const gliding = computed(() => smooth.value.some((value, i) => !Object.is(value, target.value[i])))

// A real minus sign, as wide as the plus.
const minus = (text: string) => text.replace('-', '−')
const show = (value: number) => Number.isFinite(value) ? minus((props.format ?? formatNumber)(value)) : '–'
/** How far from the base, with its sign: +120 or −80. */
function signed(value: number): string {
  if (!Number.isFinite(value)) return '–'
  // Twelve digits: 112.1 − 100 is 12.099999999999994.
  const distance = Number((value - level.value).toPrecision(12))
  return `${distance > 0 ? '+' : distance < 0 ? '−' : ''}${(props.format ?? formatNumber)(Math.abs(distance))}`
}
const sideOf = (value: number) => value > level.value
  ? { label: props.above, color: ABOVE }
  : value < level.value ? { label: props.below, color: BELOW } : {}

// The base always has its number, also when it isn't a round one.
const yLabels = computed(() => [level.value, ...scale.value.ticks].map(value => minus(formatCompact(value))))
const box = computed(() => ({
  left: labelWidth(yLabels.value) + 14, right: width.value - 12, top: 10 + smooth.value[3]!, bottom: props.height - 34 - smooth.value[4]!,
}))
const toX = computed(() => linear([0, Math.max(1, shown.value.length - 1)], [box.value.left, box.value.right]))
const toY = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [box.value.bottom, box.value.top]))
const baseY = computed(() => toY.value(smooth.value[2]!))
const points = computed<ChartPoint[]>(() => shown.value.map((_, i) => ({ x: toX.value(i), y: toY.value(smooth.value[i + FIRST]!) })))

const yTicks = computed(() => [
  { at: baseY.value, label: yLabels.value[0]! },
  ...scale.value.ticks.map((value, i) => ({ at: toY.value(value), label: yLabels.value[i + 1]! })).filter(tick => Math.abs(tick.at - baseY.value) >= 14),
])
const xTicks = computed(() => {
  const short = names.value.map(name => name.length > 16 ? `${name.slice(0, 15).trimEnd()}…` : name)
  const ticks: Array<{ at: number, label: string, end: number }> = []
  for (const i of pickLabels(short.length, box.value.right - box.value.left, labelWidth(short) + 20)) {
    const label = short[i]!
    const half = labelWidth([label]) / 2
    // The first and last label may not stick out of the chart.
    const at = Math.max(half, Math.min(width.value - half, toX.value(i)))
    if (ticks.length === 0 || at - half >= ticks.at(-1)!.end + 8) ticks.push({ at, label, end: at + half })
  }
  return ticks
})

const line = computed(() => linePath(points.value, props.curve))

/** How far the entrance is when the line reaches point `i`. */
const reachedAt = (i: number) => DRAWING * (1 - Math.sqrt(1 - i / Math.max(1, shown.value.length - 1)))
const drawnTo = computed(() => {
  const part = 1 - (1 - Math.min(1, progress.value / DRAWING)) ** 2
  return part > 0 ? box.value.left + part * (box.value.right - box.value.left) + 1 : 0
})

/** From the base to the line, one shape for every part without a gap. */
const fill = computed(() => {
  if (!props.area) return ''
  const parts: ChartPoint[][] = [[]]
  points.value.forEach(({ x, y }, i) => {
    if (!Number.isFinite(y)) return void parts.push([])
    const grown = progress.value < 1 ? easeOut((progress.value - reachedAt(i)) / (1 - DRAWING)) : 1
    parts.at(-1)!.push({ x, y: baseY.value + (y - baseY.value) * grown })
  })
  return parts.filter(part => part.length > 1).map(part => `${linePath(part, props.curve)}V${baseY.value}H${part[0]!.x}Z`).join('')
})

/** Where the line lies on the base it is neither above nor below, so it is grey. */
const flat = computed(() => {
  const on = (i: number) => smooth.value[i + FIRST] === smooth.value[2]
  return points.value.map(({ x }, i) => {
    if (!on(i)) return ''
    const before = points.value[i - 1]
    const after = points.value[i + 1]
    if (props.curve === 'step') {
      const from = before && Number.isFinite(before.y) ? (before.x + x) / 2 : x
      const to = after && Number.isFinite(after.y) ? (after.x + x) / 2 : x
      return `M${from},${baseY.value}H${to}`
    }
    if (after && on(i + 1)) return `M${x},${baseY.value}H${after.x}`
    // A dot of its own, with a gap on both sides.
    return Number.isFinite(before?.y) || Number.isFinite(after?.y) ? '' : `M${x},${baseY.value}h0`
  }).join('')
})

const halves = computed(() => {
  const middle = Math.max(0, Math.min(props.height, baseY.value))
  const ys = points.value.map(point => point.y).filter(Number.isFinite)
  return [
    { name: 'above', color: ABOVE, y: 0, height: middle, from: baseY.value, to: Math.min(middle - 1, ...ys) },
    { name: 'below', color: BELOW, y: middle, height: props.height - middle, from: baseY.value, to: Math.max(middle + 1, ...ys) },
  ]
})

const marks = computed(() => {
  if (!props.peaks) return []
  const known = numbers.value.filter(Number.isFinite)
  return [
    { name: 'above', value: Math.max(...known), sign: '▲', word: props.above, color: ABOVE, dy: -14 },
    { name: 'below', value: Math.min(...known), sign: '▼', word: props.below, color: BELOW, dy: 23 },
  ].flatMap((mark) => {
    // Only a side that the line really visits.
    if (!(mark.name === 'above' ? mark.value > level.value : mark.value < level.value)) return []
    const index = numbers.value.indexOf(mark.value)
    const text = signed(mark.value)
    // Stays clear of the numbers on the left. A word that doesn't fit is left out.
    const word = mark.word && labelWidth([`▲ ${text} ${mark.word}`]) <= width.value - box.value.left ? mark.word : ''
    const half = labelWidth([`▲ ${text} ${word}`]) / 2
    const { x, y } = points.value[index]!
    const labelX = Math.max(box.value.left + half, Math.min(width.value - half, x))
    // The tooltip may land on this label and says more, so the label makes way.
    const covered = active.value !== null && Math.abs(toX.value(active.value) - labelX) < half + 170
    return [{ ...mark, text, word, x, y, labelX, covered, shown: !gliding.value && progress.value >= Math.min(1, reachedAt(index) + 0.1) }]
  })
})

const locate = (x: number) => nearest(points.value.map(point => point.x), x)
/** Where the expectation begins, in pixels. */
const forecastFrom = computed(() => {
  // Zoomed in, some of those points can be out of sight.
  const hidden = props.brush && !props.loading ? props.data.length - 1 - zoom.value[1] : 0
  const points = Math.min(Math.round(props.forecast) - hidden, shown.value.length - 1)
  return points > 0 ? toX.value(shown.value.length - 1 - points) : null
})
const isForecast = (i: number) => forecastFrom.value !== null && toX.value(i) > forecastFrom.value + 0.5
const tip = computed(() => {
  const i = active.value
  if (range.value) {
    // Comparing: what changed between the two points, from left to right.
    const [from, to] = [Math.min(...range.value), Math.max(...range.value)]
    const { x, y } = points.value[range.value[1]]!
    return { x, y: Number.isFinite(y) ? y : baseY.value, title: `${names.value[from]} – ${names.value[to]}`, rows: [{ value: minus(changeText(numbers.value[from]!, numbers.value[to]!, props.format ?? formatNumber)) }] }
  }
  const value = i === null ? undefined : numbers.value[i]
  if (i === null || value === undefined) return null
  const { x, y } = points.value[i]!
  const rows = [{ ...sideOf(value), value: signed(value) }]
  return {
    x, y: Number.isFinite(y) ? y : baseY.value, title: isForecast(i) ? `${names.value[i]} · ${props.forecastLabel}` : names.value[i],
    // With another base than 0, the value and the distance are two different numbers.
    rows: level.value === 0 || !Number.isFinite(value) ? rows : [{ value: show(value) }, ...rows],
  }
})
const table = computed(() => ({
  columns: [props.x, props.y, ...(level.value === 0 ? [] : [`${props.above} / ${props.below}`])],
  rows: shown.value.map((_, i) => {
    const value = numbers.value[i]!
    return [names.value[i]!, ...(level.value === 0 ? [] : [show(value)]), signed(value)]
  }),
}))

// --- What goes behind and in front of the line ---------------------------------
function xOf(name: string | number): number | undefined {
  const i = names.value.indexOf(String(name))
  return i === -1 ? undefined : toX.value(i)
}
const trends = computed(() => {
  const trend = props.trend ? trendOf(numbers.value) : null
  return trend ? [{ from: toY.value(trend.from), to: toY.value(trend.to), color: 'currentcolor' }] : []
})
const valueLabels = computed(() => props.values && !gliding.value ? [{ points: points.value, texts: numbers.value.map(show) }] : [])
const notePlaces = computed(() => props.notes.flatMap((note) => {
  const i = names.value.indexOf(note.at)
  return i === -1 ? [] : [{ ...points.value[i]!, text: note.text, color: sideOf(numbers.value[i]!).color }]
}))
const rangePlaces = computed<[number, number] | null>(() => range.value && [toX.value(range.value[0]), toX.value(range.value[1])])
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:range="range"
    class="remco-profit-loss-chart" :label :height :table :tip :locate :xs="points.map(point => point.x)" :count="shown.length" :duration :start :select :loading
  >
    <defs>
      <template v-for="half in halves" :key="half.name">
        <clipPath :id="`${id}-${half.name}`"><rect x="0" :y="half.y" :width :height="half.height" /></clipPath>
        <linearGradient :id="`${id}-${half.name}-fill`" gradientUnits="userSpaceOnUse" x1="0" x2="0" :y1="half.from" :y2="half.to">
          <stop offset="0" :stop-color="half.color" stop-opacity="0.04" />
          <stop offset="1" :stop-color="half.color" stop-opacity="0.3" />
        </linearGradient>
      </template>
      <template v-if="forecastFrom !== null">
        <clipPath :id="`${id}-known`"><rect x="0" y="0" :width="forecastFrom" :height /></clipPath>
        <clipPath :id="`${id}-later`"><rect :x="forecastFrom" y="0" :width="Math.max(0, width - forecastFrom)" :height /></clipPath>
      </template>
      <clipPath v-if="progress < 1" :id="`${id}-drawn`"><rect x="0" y="0" :width="drawnTo" :height /></clipPath>
    </defs>
    <ChartBehind v-bind="box" :background :bands :to-y="toY" :x-of="xOf" />
    <ChartAxes v-bind="box" :lines="gridLines" :tip :width :bottom="height - 34" :x="xTicks" :y="yTicks" :grid="grid ? 'y' : 'none'" :baseline="baseY" />
    <g :clip-path="progress < 1 ? `url(#${id}-drawn)` : undefined">
      <g v-for="half in halves" :key="half.name" :class="half.name" :clip-path="`url(#${id}-${half.name})`">
        <path v-if="fill" class="fill" :d="fill" :fill="`url(#${id}-${half.name}-fill)`" />
        <path class="line" :d="line" :stroke="half.color" :clip-path="forecastFrom === null ? undefined : `url(#${id}-known)`" />
        <path v-if="forecastFrom !== null" class="line is-forecast" :d="line" :stroke="half.color" :clip-path="`url(#${id}-later)`" />
      </g>
      <template v-if="flat">
        <path class="line eraser" :d="flat" />
        <path class="line flat" :d="flat" />
      </template>
    </g>
    <g v-for="mark in marks" :key="mark.name" class="peak" :class="[`is-${mark.name}`, { 'is-hidden': !mark.shown }]">
      <circle class="dot" :cx="mark.x" :cy="mark.y" r="4.5" :fill="mark.color" />
      <text v-if="!values" :class="{ 'is-covered': mark.covered }" :x="mark.labelX" :y="mark.y + mark.dy" text-anchor="middle">
        <tspan :fill="mark.color">{{ mark.sign }}</tspan><tspan class="value" dx="5">{{ mark.text }}</tspan><tspan v-if="mark.word" class="word" dx="5">{{ mark.word }}</tspan>
      </text>
    </g>
    <ChartHover
      :top="box.top" :bottom="box.bottom" :width :label="tip?.title"
      :lines="tip ? [{ points, color: sideOf(numbers[active!]!).color ?? 'currentcolor' }] : []" :curve
    />
    <ChartFront v-bind="box" :trends :values="valueLabels" :notes="notePlaces" :range="rangePlaces" :ready="progress === 1" />
    <template v-if="brush && data.length > 2" #below>
      <ChartBrush
        v-model:range="zoom" v-model:dragging="zooming" :left="box.left" :right="width - box.right" :names="data.map(row => String(row[x] ?? ''))"
        :lines="[{ color: 'currentcolor', values: data.map(row => typeof row[y] === 'number' ? Number(row[y]) : Number.NaN) }]"
      />
    </template>
  </ChartFrame>
</template>

<style scoped>
.line {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.line.is-forecast {
  stroke-dasharray: 5 6;
}

/* The grey is see-through, so first take away the two colours below it. */
.eraser {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 3;
}

.flat {
  stroke: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
}

.dot {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
}

.peak {
  transition: opacity 0.35s ease;
}

/* Gone at once, so a label never slides across the line. */
.peak.is-hidden {
  opacity: 0;
  transition: none;
}

text {
  fill: currentcolor;
  font-size: 12px;
  transition: opacity 0.35s ease;
}

/* An edge in the background colour, so a grid line doesn't run through the letters. */
.value,
.word {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 5;
  stroke-linejoin: round;
  paint-order: stroke;
}

.is-covered {
  opacity: 0;
}

.value {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.word {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
}

@media (prefers-reduced-motion: reduce) {
  .peak,
  text {
    transition: none;
  }
}
</style>
