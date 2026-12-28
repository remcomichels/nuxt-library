<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartBrush from '../_shared/ChartBrush.vue'
import ChartFill from '../_shared/ChartFill.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import ChartHover from '../_shared/ChartHover.vue'
import { enter, formatCompact, formatNumber, labelWidth, linear, linePath, nearest, niceScale, pickLabels } from '../_shared/chart'
import type { ChartCurve, ChartGridLines, ChartLegendItem, ChartPoint } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { changeText, trendOf } from '../_shared/chartExtras'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { useSmooth } from '../_shared/useSmooth'

type Row = Record<string, string | number | null>

const props = withDefaults(defineProps<{
  /** One object per group, such as { month: 'Jan', made: 120, sold: 90 }. null leaves a gap. */
  data: Row[]
  /** The key with the text for below the chart. */
  x: string
  /** axis 'right' gives a series the scale on the right, for another unit. */
  series: Array<{ key: string, label?: string, color?: string, type: 'bar' | 'line' | 'area', axis?: 'left' | 'right' }>
  /** What the chart shows, for screen readers. */
  label: string
  target?: number
  targetLabel?: string
  barWidth?: number
  points?: boolean
  height?: number
  curve?: ChartCurve
  /** Shows the numbers at the bars and points, where they fit. */
  values?: boolean
  /** How many of the last groups are an expectation. They get stripes and dashed lines. */
  forecast?: number
  forecastLabel?: string
  /** A straight dashed line per series that shows where it is going. */
  trend?: boolean
  notes?: ChartNote[]
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  /** Compare two groups by dragging over the chart. */
  select?: boolean
  /** A strip below the chart to zoom in with. */
  brush?: boolean
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  target: undefined, targetLabel: 'Target', barWidth: 24, points: true, height: 320, curve: 'natural',
  values: false, forecast: 0, forecastLabel: 'Forecast', trend: false, notes: () => [], bands: () => [], background: 'none',
  grid: true, gridLines: 'solid', select: false, brush: false, loading: false, legend: true, duration: 1.8, start: 85, format: undefined,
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
const shown = computed(() => props.brush && !props.loading ? props.data.slice(zoom.value[0], zoom.value[1] + 1) : props.data)

const names = computed(() => shown.value.map(row => String(row[props.x] ?? '')))
const marks = computed(() => props.series.map((mark, index) => ({ ...mark, index, label: mark.label ?? mark.key, color: chartColor(index, mark.color) })))
const bars = computed(() => marks.value.filter(mark => mark.type === 'bar'))
const lines = computed(() => marks.value.filter(mark => mark.type !== 'bar'))
const hasTarget = computed(() => Number.isFinite(props.target))
const valueOf = (row: Row, key: string) => Number.isFinite(row[key]) ? row[key] as number : Number.NaN

/** Which series use the scale on the right. When all of them do, there is only one scale. */
const onRight = computed(() => props.series.map(mark => mark.axis === 'right' && props.series.some(other => other.axis !== 'right')))
const twoScales = computed(() => onRight.value.includes(true))
function scaleOf(right: boolean) {
  const known = shown.value.flatMap(row => props.series.filter((_, m) => onRight.value[m] === right).map(mark => valueOf(row, mark.key))).filter(Number.isFinite)
  if (hasTarget.value && !right) known.push(props.target!)
  // Not Math.min(...known): that fails on very long lists.
  return niceScale(known.reduce((a, b) => Math.min(a, b), 0), known.reduce((a, b) => Math.max(a, b), 0))
}
const scale = computed(() => scaleOf(false))
const rightScale = computed(() => twoScales.value ? scaleOf(true) : scale.value)
// Row by row, so a longer or shorter list keeps every value with its own mark.
const HEAD = 5
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, hasTarget.value ? props.target! : Number.NaN, rightScale.value.min, rightScale.value.max,
  ...shown.value.flatMap(row => props.series.map(mark => valueOf(row, mark.key))),
], () => zooming.value ? 0 : 0.7)
const smoothValue = (row: number, mark: number) => smooth.value[HEAD + row * props.series.length + mark] ?? Number.NaN

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
const shorten = (text: string, room: number) => {
  const most = Math.max(2, Math.floor(room / labelWidth(['x'], 12)))
  return text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text
}

// The target has its own column on the right, so its text never lies on a mark.
const targetText = computed(() => {
  // With a scale on the right there is no room, and the text stands on its line.
  if (!hasTarget.value || twoScales.value) return null
  const room = Math.max(56, width.value * 0.18)
  const full = show(props.target!)
  const number = labelWidth([full]) <= room ? full : formatCompact(props.target!)
  const nameFits = labelWidth([props.targetLabel]) <= room
  // A name that is too long moves to the legend, if there is one.
  const name = nameFits ? props.targetLabel : props.legend ? '' : shorten(props.targetLabel, room)
  return { name, number, inLegend: !nameFits, width: labelWidth([name, number]) }
})

const box = computed(() => ({
  left: labelWidth(scale.value.ticks.map(formatCompact)) + 14, right: width.value - (targetText.value ? targetText.value.width + 14 : twoScales.value ? labelWidth(rightScale.value.ticks.map(formatCompact)) + 14 : 2), top: 14, bottom: props.height - 34,
}))
const slot = computed(() => Math.max(0, box.value.right - box.value.left) / Math.max(1, shown.value.length))
const middle = (i: number) => box.value.left + slot.value * (i + 0.5)
const toY = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [box.value.bottom, box.value.top]))
const toRightY = computed(() => linear([smooth.value[3]!, smooth.value[4]!], [box.value.bottom, box.value.top]))
/** The height of a value on the scale of this series. */
const heightOf = (mark: number, value: number) => (onRight.value[mark] ? toRightY : toY).value(value)
const zero = computed(() => toY.value(0))
const targetY = computed(() => hasTarget.value ? toY.value(smooth.value[2]!) : Number.NaN)

// The entrance: the bars grow in the first part, the lines cross them in the second.
const hasBars = computed(() => bars.value.length > 0 && shown.value.length > 0)
const barsIn = computed(() => hasBars.value && lines.value.length > 0 ? progress.value / 0.55 : progress.value)
const linesIn = computed(() => hasBars.value ? (progress.value - 0.45) / 0.55 : progress.value)

const barSize = computed(() => {
  const count = Math.max(1, bars.value.length)
  const room = slot.value > 6 ? Math.min(slot.value * 0.72, slot.value - 2) : slot.value * 0.6
  const gap = count > 1 ? Math.min(2, room / count / 2) : 0
  return { gap, thick: Math.max(0.1, Math.min(24, Math.max(1, props.barWidth), (room - gap * (count - 1)) / count)) }
})
const offsetOf = (b: number) => b * (barSize.value.thick + barSize.value.gap) - (bars.value.length * (barSize.value.thick + barSize.value.gap) - barSize.value.gap) / 2
/** The first group that is an expectation. */
const firstForecast = computed(() => {
  // Zoomed in, some of those groups can be out of sight.
  const hidden = props.brush && !props.loading ? props.data.length - 1 - zoom.value[1] : 0
  return shown.value.length - Math.max(0, Math.min(Math.round(props.forecast) - hidden, shown.value.length - 1))
})
const isForecast = (i: number) => i >= firstForecast.value
/** Where the dashed part of the lines begins, in pixels. */
const forecastFrom = computed(() => firstForecast.value < shown.value.length ? middle(firstForecast.value - 1) : null)
/** All bars of one series as one shape, and one for the expected bars: that stays quick with hundreds of rows. */
const barPaths = computed(() => bars.value.map((mark, b) => {
  const { thick } = barSize.value
  const offset = offsetOf(b)
  const base = heightOf(mark.index, 0)
  const paths = shown.value.map((_, i) => {
    const grown = enter(barsIn.value, i, shown.value.length, 0.5)
    return barPath(middle(i) + offset, thick, base, base + (heightOf(mark.index, smoothValue(i, mark.index)) - base) * grown)
  })
  return { known: paths.slice(0, firstForecast.value).join(''), later: paths.slice(firstForecast.value).join('') }
}))

const round = (value: number) => Math.round(value * 100) / 100
/** A square foot at `from`, round corners at `to`. Works upwards and downwards. */
function barPath(left: number, thick: number, from: number, to: number): string {
  const size = Math.abs(to - from)
  if (!(size >= 0.05)) return ''
  const r = Math.min(4, thick / 2, size)
  const turn = to + (to < from ? r : -r)
  const right = left + thick
  return `M${round(left)},${round(from)}V${round(turn)}Q${round(left)},${round(to)} ${round(left + r)},${round(to)}H${round(right - r)}Q${round(right)},${round(to)} ${round(right)},${round(turn)}V${round(from)}Z`
}

const linePoints = computed(() => lines.value.map(mark => shown.value.map((_, i) => ({ x: middle(i), y: heightOf(mark.index, smoothValue(i, mark.index)) }))))
const linePaths = computed(() => linePoints.value.map(points => linePath(points, props.curve)))
/** The line, closed along zero. Every gap starts a new shape. */
const areaPaths = computed(() => linePoints.value.map((points, i) => {
  if (lines.value[i]!.type !== 'area') return ''
  const base = heightOf(lines.value[i]!.index, 0)
  const runs: ChartPoint[][] = [[]]
  for (const point of points) {
    if (Number.isFinite(point.y)) runs.at(-1)!.push(point)
    else runs.push([])
  }
  return runs.filter(run => run.length > 1).map(run => `${linePath(run, props.curve)}V${round(base)}H${round(run[0]!.x)}Z`).join('')
}))
/** How far each line has crossed the chart. 20px past the last point, so its dot can grow too. */
const wipes = computed(() => lines.value.map((_, i) => {
  const from = middle(0) - 6
  return from + (middle(shown.value.length - 1) + 20 - from) * enter(linesIn.value, i, lines.value.length, 0.75)
}))
const showPoints = computed(() => props.points && slot.value >= 16)
const grown = (line: number, x: number) => progress.value >= 1 ? 1 : Math.min(1, Math.max(0, (wipes.value[line]! - x) / 20))
const isDimmed = (index: number) => focused.value !== null && focused.value !== index

const xTicks = computed(() => {
  const most = Math.max(84, slot.value - 12)
  const texts = names.value.map(name => shorten(name, most))
  let end = Number.NEGATIVE_INFINITY
  return pickLabels(texts.length, box.value.right - box.value.left, labelWidth(texts) + 14).flatMap((i) => {
    const half = labelWidth([texts[i]!]) / 2
    // The outer labels move inwards rather than sticking out.
    const at = Math.max(half, Math.min(width.value - half, middle(i)))
    if (at - half < end + 4) return []
    end = at + half
    return [{ at, label: texts[i]! }]
  })
})
const yRight = computed(() => twoScales.value ? rightScale.value.ticks.map(value => ({ at: toRightY.value(value), label: formatCompact(value) })) : [])
const yTicks = computed(() => scale.value.ticks.map(value => ({ at: toY.value(value), label: formatCompact(value) })))

const locate = (x: number) => nearest(shown.value.map((_, i) => middle(i)), x)
const tip = computed(() => {
  const i = range.value ? range.value[1] : active.value
  const row = i === null ? undefined : shown.value[i]
  if (i === null || !row) return null
  const highest = Math.min(...marks.value.map(mark => heightOf(mark.index, smoothValue(i, mark.index))).filter(Number.isFinite), zero.value)
  if (range.value) {
    // Comparing: what changed between the two groups, from left to right.
    const [from, to] = [Math.min(...range.value), Math.max(...range.value)]
    const change = (key: string) => changeText(valueOf(shown.value[from]!, key), valueOf(shown.value[to]!, key), props.format ?? formatNumber)
    return { x: middle(i), y: highest, title: `${names.value[from]} – ${names.value[to]}`, rows: marks.value.map(mark => ({ label: mark.label, color: mark.color, value: change(mark.key) })) }
  }
  return {
    x: middle(i), y: highest, title: isForecast(i) ? `${names.value[i]} · ${props.forecastLabel}` : names.value[i],
    rows: marks.value.map(mark => ({ label: mark.label, color: mark.color, value: show(valueOf(row, mark.key)) })),
  }
})

const legendItems = computed<ChartLegendItem[]>(() => {
  const items: ChartLegendItem[] = marks.value.map(({ label, color, type }) => type === 'area'
    ? { label, shape: 'block', color: `linear-gradient(${color} 2px, color-mix(in srgb, ${color} 28%, transparent) 2px)` }
    : { label, color, shape: type === 'line' ? 'line' : 'block' })
  if (targetText.value?.inLegend) items.push({ label: props.targetLabel, shape: 'line', color: 'repeating-linear-gradient(90deg, currentcolor 0 4px, transparent 4px 9px)' })
  return props.legend && items.length > 1 ? items : []
})
const table = computed(() => ({
  columns: [props.x, ...marks.value.map(mark => mark.label), ...(hasTarget.value ? [props.targetLabel] : [])],
  rows: shown.value.map((row, i) => [
    names.value[i]!, ...marks.value.map(mark => show(valueOf(row, mark.key))), ...(hasTarget.value ? [show(props.target!)] : []),
  ]),
}))

// --- What goes behind and in front of the marks --------------------------------
function xOf(name: string | number, side: 'from' | 'to'): number | undefined {
  const i = names.value.indexOf(String(name))
  return i === -1 ? undefined : middle(i) + (side === 'from' ? -0.5 : 0.5) * slot.value
}
/** Every end of a bar and every point, per series. */
const ends = computed(() => marks.value.map((mark) => {
  const b = bars.value.indexOf(mark)
  return shown.value.map((_, i) => ({ x: middle(i) + (b < 0 ? 0 : offsetOf(b) + barSize.value.thick / 2), y: heightOf(mark.index, smoothValue(i, mark.index)) }))
}))
const trends = computed(() => props.trend
  ? marks.value.flatMap((mark) => {
      const trend = trendOf(shown.value.map(row => valueOf(row, mark.key)), 0.5)
      return trend ? [{ from: heightOf(mark.index, trend.from), to: heightOf(mark.index, trend.to), color: mark.color, dimmed: isDimmed(mark.index) }] : []
    })
  : [])
const valueLabels = computed(() => props.values ? marks.value.map((mark, m) => ({ points: ends.value[m]!, texts: shown.value.map(row => show(valueOf(row, mark.key))) })) : [])
const notePlaces = computed(() => props.notes.flatMap((note) => {
  const m = Math.max(0, props.series.findIndex(mark => mark.key === note.series))
  const point = ends.value[m]?.[names.value.indexOf(note.at)]
  return point ? [{ ...point, text: note.text, color: marks.value[m]!.color }] : []
}))
const goal = computed(() => hasTarget.value && twoScales.value ? { at: targetY.value, label: props.targetLabel, value: show(props.target!) } : null)
/** The bars and lines: the name of the target stays off them. */
const inWay = computed(() => goal.value
  ? marks.value.flatMap((mark, m) => {
      const points = ends.value[m]!
      if (mark.type === 'bar') {
        const half = barSize.value.thick / 2
        return points.map(({ x, y }) => ({ left: x - half, right: x + half, top: Math.min(y, zero.value), bottom: Math.max(y, zero.value) }))
      }
      return points.slice(1).map((to, i) => ({ left: points[i]!.x, right: to.x, top: Math.min(points[i]!.y, to.y) - 4, bottom: Math.max(points[i]!.y, to.y) + 4 }))
    }).filter(({ top, bottom }) => Number.isFinite(top + bottom))
  : [])
const rangePlaces = computed<[number, number] | null>(() => range.value && [middle(Math.min(...range.value)) - slot.value / 2, middle(Math.max(...range.value)) + slot.value / 2])
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused" v-model:range="range"
    class="remco-composed-chart" :label :height :table :tip :locate :xs="shown.map((_, i) => middle(i))" :count="shown.length" :duration :start :select :loading placeholder="bars" :legend="legendItems"
  >
    <defs>
      <template v-if="progress < 1">
        <clipPath v-for="(line, i) in lines" :id="`${id}-${i}`" :key="line.index">
          <rect x="0" y="-10" :width="wipes[i]" :height="height + 20" />
        </clipPath>
      </template>
      <template v-if="forecastFrom !== null">
        <clipPath :id="`${id}-known`"><rect x="0" y="-10" :width="forecastFrom" :height="height + 20" /></clipPath>
        <clipPath :id="`${id}-later`"><rect :x="forecastFrom" y="-10" :width="Math.max(0, width - forecastFrom)" :height="height + 20" /></clipPath>
        <ChartFill v-for="(bar, i) in bars" :id="`${id}-bar-${i}`" :key="bar.index" kind="pattern" :color="bar.color" />
      </template>
    </defs>
    <ChartBehind v-bind="box" :background :bands :to-y="toY" :x-of="xOf" />
    <ChartHover :top="box.top" :bottom="box.bottom" :width :lines="[]" :band="Math.max(slot, 2)" />
    <ChartAxes v-bind="box" :tip :width :x="xTicks" :y="yTicks" :y-right="yRight" :lines="gridLines" :grid="grid ? 'y' : 'none'" />
    <template v-for="(line, i) in lines" :key="line.index">
      <path
        v-if="areaPaths[i]" class="area" :class="{ 'is-dimmed': isDimmed(line.index) }" :d="areaPaths[i]" :fill="line.color"
        :clip-path="progress < 1 ? `url(#${id}-${i})` : undefined"
      />
    </template>
    <path v-for="(bar, i) in bars" :key="bar.index" class="bars" :class="{ 'is-dimmed': isDimmed(bar.index) }" :d="barPaths[i]!.known" :fill="bar.color" />
    <template v-for="(bar, i) in bars" :key="bar.index">
      <path v-if="barPaths[i]!.later" class="bars is-forecast" :class="{ 'is-dimmed': isDimmed(bar.index) }" :d="barPaths[i]!.later" :fill="`url(#${id}-bar-${i})`" />
    </template>
    <line class="base" :x1="box.left" :x2="box.right" :y1="zero" :y2="zero" />
    <g v-if="targetText && Number.isFinite(targetY)" class="target" :class="{ 'is-dimmed': isDimmed(marks.length) }">
      <line :x1="box.left" :x2="box.left + (box.right - box.left) * enter(progress, 0, 2, 0.6)" :y1="targetY" :y2="targetY" />
      <text v-if="targetText.name" class="target-name" :x="box.right + 8" :y="targetY - 3">{{ targetText.name }}</text>
      <text :x="box.right + 8" :y="targetY" :dy="targetText.name ? '1em' : '0.35em'">{{ targetText.number }}</text>
    </g>
    <g v-for="(line, i) in lines" :key="line.index" class="line" :class="{ 'is-dimmed': isDimmed(line.index) }">
      <g :clip-path="progress < 1 ? `url(#${id}-${i})` : undefined">
        <path class="edge" :d="linePaths[i]" />
        <path :d="linePaths[i]" :stroke="line.color" :clip-path="forecastFrom === null ? undefined : `url(#${id}-known)`" />
        <path v-if="forecastFrom !== null" class="is-forecast" :d="linePaths[i]" :stroke="line.color" :clip-path="`url(#${id}-later)`" />
      </g>
      <template v-for="(point, j) in linePoints[i]" :key="j">
        <circle
          v-if="Number.isFinite(point.y) && showPoints && line.type === 'line'"
          :cx="point.x" :cy="point.y" :r="4 * grown(i, point.x)" :fill="line.color"
        />
      </template>
    </g>
    <ChartHover
      :top="box.top" :bottom="box.bottom" :width :label="tip?.title" :cross="false" :curve
      :lines="lines.map((line, i) => ({ points: linePoints[i]!, color: line.color, dimmed: isDimmed(line.index) }))"
    />
    <ChartFront v-bind="box" :trends :values="valueLabels" :notes="notePlaces" :goal :marks="inWay" :range="rangePlaces" :ready="progress === 1" />
    <template v-if="brush && data.length > 2" #below>
      <ChartBrush
        v-model:range="zoom" v-model:dragging="zooming" :left="box.left" :right="width - box.right" :names="data.map(row => String(row[x] ?? ''))"
        :lines="marks.map(mark => ({ color: mark.color, values: data.map(row => valueOf(row, mark.key)) }))"
      />
    </template>
  </ChartFrame>
</template>

<style scoped>
.area {
  fill-opacity: 0.12;
}

.area,
.bars,
.line,
.target {
  transition: opacity 0.35s ease;
}

.line path {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* Keeps a line clear where it crosses a bar with about the same brightness. */
.line .edge {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 5;
}

.line .is-forecast {
  stroke-dasharray: 5 6;
}

.line circle {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
}

.base {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  shape-rendering: crispedges;
}

.target line {
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-opacity: 0.8;
  stroke-dasharray: 5 5;
}

.target text {
  fill: currentcolor;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.target .target-name {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-weight: 400;
}

/* After the marks: it has to win from their own opacity. */
.is-dimmed {
  opacity: 0.2;
}
</style>
