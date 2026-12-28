<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartBrush from '../_shared/ChartBrush.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import ChartHover from '../_shared/ChartHover.vue'
import { curveAt, formatCompact, formatNumber, labelWidth, linear, linePath, nearest, niceScale, pickLabels } from '../_shared/chart'
import type { ChartCurve, ChartGridLines, ChartPoint, ChartTick } from '../_shared/chart'
import { changeText, trendOf } from '../_shared/chartExtras'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'

const props = withDefaults(defineProps<{
  /** One object per point, such as { month: 'Jan', visitors: 120 }. null leaves a gap. */
  data: Array<Record<string, string | number | null>>
  /** The key with the text for below the chart. */
  x: string
  /** The lines to draw. axis 'right' gives a line the scale on the right. */
  series: Array<{ key: string, label?: string, color?: string, axis?: 'left' | 'right' }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  curve?: ChartCurve
  /** Names at the end of the lines. Without room for them, the legend takes over. */
  endLabels?: boolean
  dots?: boolean
  /** Whether the numbers on the left always include zero. */
  zero?: boolean
  /** A dashed line to compare with, such as { value: 2500, label: 'Goal' }. */
  reference?: { value: number, label?: string }
  /** What happens at a missing value: an empty space, a line across it or a dashed line across it. */
  gaps?: 'open' | 'connect' | 'dashed'
  /** How many of the last points are an expectation. They get a dashed line. */
  forecast?: number
  forecastLabel?: string
  /** Shows the numbers at the points, where they fit. */
  values?: boolean
  /** A straight dashed line per series that shows where it is going. */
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
  height: 320, curve: 'natural', endLabels: true, dots: false, zero: true, reference: undefined,
  gaps: 'open', forecast: 0, forecastLabel: 'Forecast', values: false, trend: false, notes: () => [], bands: () => [], background: 'none',
  grid: true, gridLines: 'solid', select: false, brush: false, loading: false, legend: true, duration: 1.6, start: 85, format: undefined,
})

/** From this width there is room for end labels. The same number is in the CSS below. */
const WIDE = 480
const LABEL_GAP = 18

const id = useId()
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
/** The two points someone compares. */
const range = ref<[number, number] | null>(null)
/** The line right under the pointer. */
const near = ref<number | null>(null)
/** What the strip below the chart shows: the first and last row. */
const zoom = ref<[number, number]>([0, Math.max(0, props.data.length - 1)])
const zooming = ref(false)
watch(() => props.data.length, (count) => { zoom.value = [0, Math.max(0, count - 1)] })
// Other points in sight: what someone compared is gone. At once, before anything is drawn with it.
watch([zoom, () => props.data.length], () => { range.value = null }, { flush: 'sync' })
const rows = computed(() => props.brush && !props.loading ? props.data.slice(zoom.value[0], zoom.value[1] + 1) : props.data)
const highlighted = computed(() => focused.value ?? (range.value ? null : near.value))
/** Whether there was an entrance: only then a glow is left to fade out. */
const played = ref(false)
watch(progress, (now) => { if (now < 1) played.value = true })
watch(active, (now) => { if (now === null) near.value = null })

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))
const shorten = (text: string, space: number, fontSize = 12) => {
  const fits = Math.max(3, Math.floor(space / (fontSize * 0.6)))
  return text.length > fits ? `${text.slice(0, fits - 1).trimEnd()}…` : text
}
const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'

const names = computed(() => rows.value.map(row => String(row[props.x] ?? '')))
const lines = computed(() => props.series.map((line, i) => ({ ...line, label: line.label ?? line.key, color: chartColor(i, line.color) })))
const valueOf = (row: Record<string, string | number | null>, key: string) => typeof row[key] === 'number' ? row[key] : Number.NaN
/** Per line, the value of every row. NaN where there is none. */
const amounts = computed(() => props.series.map(line => rows.value.map(row => valueOf(row, line.key))))
const goal = computed(() => props.reference && Number.isFinite(props.reference.value) ? props.reference.value : Number.NaN)

/** The lines that use the scale on the right. When all of them do, there is only one scale. */
const onRight = computed(() => props.series.map(line => line.axis === 'right' && props.series.some(other => other.axis !== 'right')))
const twoScales = computed(() => onRight.value.includes(true))
function scaleOf(lists: number[][], ...others: number[]) {
  const known = [...lists.flat(), ...others, props.zero ? 0 : Number.NaN].filter(Number.isFinite)
  return known.length > 0 ? niceScale(known.reduce((a, b) => Math.min(a, b)), known.reduce((a, b) => Math.max(a, b))) : niceScale(0, 0)
}
const scale = computed(() => scaleOf(amounts.value.filter((_, s) => !onRight.value[s]), goal.value))
const rightScale = computed(() => twoScales.value ? scaleOf(amounts.value.filter((_, s) => onRight.value[s])) : scale.value)
function labelsOf(ticks: number[]): string[] {
  // More digits when steps are so small that two of them would read the same.
  const digits = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 12 })
  const exact = (value: number) => digits.format(value).replace('-', '−')
  return [formatCompact, formatNumber].map(format => ticks.map(format)).find(labels => new Set(labels).size === labels.length) ?? ticks.map(exact)
}
const tickLabels = computed(() => labelsOf(scale.value.ticks))
const rightLabels = computed(() => twoScales.value ? labelsOf(rightScale.value.ticks) : [])

// Names at the end of the lines. Whether they fit in the height doesn't depend
// on the width, so the server already knows. The CSS checks the width.
const endLabelWidth = computed(() => labelWidth(lines.value.map(line => line.label), 13))
const endLabelsFit = computed(() => props.endLabels && !twoScales.value && lines.value.length > 1 && endLabelWidth.value <= 150 && lines.value.length * LABEL_GAP <= props.height - 44)
const named = computed(() => endLabelsFit.value && width.value >= WIDE)

const box = computed(() => ({
  left: labelWidth(tickLabels.value) + 14, right: width.value - (named.value ? endLabelWidth.value + 18 : twoScales.value ? labelWidth(rightLabels.value) + 14 : 12), top: 10, bottom: props.height - 34,
}))
const toX = computed(() => linear([0, rows.value.length - 1], [box.value.left, box.value.right]))

// The scales, the reference line and then row after row. Every row has at least
// eight places, so a line or row more or less doesn't mix up the others.
const places = computed(() => Math.max(8, props.series.length))
const HEAD = 5
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, goal.value, rightScale.value.min, rightScale.value.max,
  ...rows.value.flatMap((_, i) => Array.from({ length: places.value }, (_, s) => amounts.value[s]?.[i] ?? Number.NaN)),
], () => zooming.value ? 0 : 0.7)
const toY = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [box.value.bottom, box.value.top]))
const toRightY = computed(() => linear([smooth.value[3]!, smooth.value[4]!], [box.value.bottom, box.value.top]))
const points = computed<ChartPoint[][]>(() => lines.value.map((_, s) => rows.value.map((_, i) => ({ x: toX.value(i), y: (onRight.value[s] ? toRightY : toY).value(smooth.value[HEAD + i * places.value + s]!) }))))
/** Where everything is once it has stopped gliding. */
const restY = computed(() => linear([scale.value.min, scale.value.max], [box.value.bottom, box.value.top]))
const restRightY = computed(() => linear([rightScale.value.min, rightScale.value.max], [box.value.bottom, box.value.top]))
const restOf = (s: number) => (onRight.value[s] ? restRightY : restY).value
const restPoints = computed<ChartPoint[][]>(() => amounts.value.map((line, s) => line.map((value, i) => ({ x: toX.value(i), y: restOf(s)(value) }))))

const xTicks = computed(() => {
  const { left, right } = box.value
  const labels = names.value.map(name => shorten(name, Math.max(48, (right - left) / 3)))
  const ticks: ChartTick[] = []
  let end = -Infinity
  for (const i of pickLabels(labels.length, right - left, labelWidth(labels) + 20)) {
    // The outer labels move inwards when they would fall off the chart.
    const half = labelWidth([labels[i]!]) / 2
    const at = clamp(toX.value(i), half, width.value - half)
    if (at - half < end + 8) continue
    ticks.push({ at, label: labels[i]! })
    end = at + half
  }
  return ticks
})
function ticksOf(numbers: number[], labels: string[], place: (value: number) => number): ChartTick[] {
  const ticks: ChartTick[] = []
  numbers.forEach((value, i) => {
    // While the scale glides, labels can be on top of each other or outside the chart.
    const at = place(value)
    const previous = ticks.at(-1)
    if (at < box.value.top - 1 || at > box.value.bottom + 1 || (previous && previous.at - at < 14)) return
    ticks.push({ at, label: labels[i]! })
  })
  return ticks
}
const yTicks = computed(() => ticksOf(scale.value.ticks, tickLabels.value, toY.value))
const yRight = computed(() => twoScales.value ? ticksOf(rightScale.value.ticks, rightLabels.value, toRightY.value) : [])
const zeroLine = computed(() => {
  const at = toY.value(0)
  return scale.value.min <= 0 && scale.value.max >= 0 && at >= box.value.top && at <= box.value.bottom ? at : undefined
})

/** Without the missing points when the line runs across them. */
const joined = (line: ChartPoint[]) => props.gaps === 'open' ? line : line.filter(point => Number.isFinite(point.y))
/** The height of a line at any x, in pixels. NaN where the line isn't. */
function heightAt(line: ChartPoint[], x: number): number {
  if (line.length < 2) return line[0]?.y ?? Number.NaN
  if (props.curve !== 'step') return curveAt(line, x, props.curve)
  const place = clamp((x - line[0]!.x) / (line[1]!.x - line[0]!.x), 0, line.length - 1)
  const before = line[Math.floor(place)]!.y
  const after = line[Math.ceil(place)]!.y
  return place % 1 < 0.5 ? before : after
}

// The name of the reference line goes where it covers the lines the least.
const referenceLabel = computed(() => {
  if (!Number.isFinite(goal.value)) return null
  const { left, right, bottom } = box.value
  const number = show(goal.value)
  const name = props.reference?.label ? shorten(props.reference.label, right - left - labelWidth([number]) - 24) : ''
  const space = labelWidth([`${name} ${number}`]) + 8
  const y = restY.value(goal.value)
  const options = [{ atEnd: false, above: true }, { atEnd: true, above: true }, { atEnd: false, above: false }, { atEnd: true, above: false }].map((option) => {
    const from = option.atEnd ? right - space : left
    const [high, low] = option.above ? [y - 24, y - 2] : [y + 2, y + 24]
    let hits = high < 0 || low > bottom + 2 ? 1000 : 0
    for (let x = from; x <= from + space; x += 6) {
      for (const line of restPoints.value) {
        const at = heightAt(line, x)
        if (at > high && at < low) hits++
      }
    }
    return { ...option, hits }
  })
  const best = options.reduce((a, b) => b.hits < a.hits ? b : a)
  return { name, number, x: best.atEnd ? right : left, anchor: best.atEnd ? 'end' as const : 'start' as const, dy: best.above ? -8 : 17 }
})

/** Moves positions apart until they are `gap` away from each other, as little as possible. */
function spread(wanted: number[], gap: number, min: number, max: number): number[] {
  const groups: Array<{ items: number[], start: number }> = []
  for (const item of wanted.map((_, i) => i).filter(i => Number.isFinite(wanted[i])).sort((a, b) => wanted[a]! - wanted[b]!)) {
    let group = { items: [item], start: clamp(wanted[item]!, min, max) }
    let previous = groups.at(-1)
    while (previous && previous.start + previous.items.length * gap > group.start) {
      groups.pop()
      const items = [...previous.items, ...group.items]
      const middle = items.reduce((sum, i, place) => sum + wanted[i]! - place * gap, 0) / items.length
      group = { items, start: clamp(middle, min, max - (items.length - 1) * gap) }
      previous = groups.at(-1)
    }
    groups.push(group)
  }
  const result = wanted.map(() => Number.NaN)
  for (const { items, start } of groups) items.forEach((i, place) => { result[i] = start + place * gap })
  return result
}
const lastOf = (line: number[]) => line.findLastIndex(Number.isFinite)
// As a part of the height, so they only glide when the data changes.
const labelPlaces = useSmooth(() => {
  const { top, bottom } = box.value
  const wanted = amounts.value.map((line, s) => restOf(s)(line[lastOf(line)] ?? Number.NaN))
  return spread(wanted, LABEL_GAP, top, bottom).map(y => (y - top) / (bottom - top))
})
const labelY = (s: number) => box.value.top + (labelPlaces.value[s] ?? Number.NaN) * (box.value.bottom - box.value.top)

/** How far line `s` is drawn, from 0 to 1. The lines start shortly after each other. */
function drawn(s: number): number {
  const wait = lines.value.length > 1 ? 0.18 * s / (lines.value.length - 1) : 0
  const t = clamp((progress.value - wait) / (lines.value.length > 1 ? 0.82 : 1), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Per line its unbroken pieces, and how far each of them is drawn. */
const drawing = computed(() => lines.value.map((line, s) => {
  const row = amounts.value[s]!
  const first = row.findIndex(Number.isFinite)
  const last = lastOf(row)
  const done = drawn(s)
  const pen = first + done * (last - first)
  const pieces: Array<{ from: number, to: number }> = []
  row.forEach((value, i) => {
    if (!Number.isFinite(value)) return
    if (pieces.length > 0 && (props.gaps === 'connect' || pieces.at(-1)!.to === i - 1)) pieces.at(-1)!.to = i
    else pieces.push({ from: i, to: i })
  })
  const parts = pieces.map(({ from, to }) => {
    const own = points.value[s]!.slice(from, to + 1).filter(point => Number.isFinite(point.y))
    const part = from === to ? Number(done > 0 && pen >= from) : clamp((pen - from) / (to - from), 0, 1)
    return { points: own, d: linePath(own, props.curve), part, single: from === to }
  })
  // The empty places between the pieces, from the end of one to the start of the next.
  const bridges = props.gaps === 'dashed' ? parts.slice(1).map((part, p) => ({ d: linePath([parts[p]!.points.at(-1)!, part.points[0]!], 'straight'), shown: part.part > 0 })) : []
  return { ...line, parts, bridges, done, end: points.value[s]![last], labelY: labelY(s), pen: done > 0 && done < 1 ? parts.findLast(({ part }) => part > 0) : undefined }
}))

/** Where the expectation begins, in pixels. */
const forecastFrom = computed(() => {
  const count = Math.min(Math.round(props.forecast), rows.value.length - 1, props.brush ? zoom.value[1] - props.data.length + 1 + Math.round(props.forecast) : Infinity)
  return count > 0 ? toX.value(rows.value.length - 1 - count) : null
})
const isForecast = (i: number) => forecastFrom.value !== null && toX.value(i) > forecastFrom.value + 0.5

const withDots = computed(() => props.dots && (box.value.right - box.value.left) / Math.max(1, rows.value.length - 1) >= 14)
/** The points of a piece that the pen has passed. */
function passed(own: ChartPoint[], part: number): boolean[] {
  let length = 0
  const lengths = own.map((point, i) => {
    const previous = own[i - 1] ?? point
    const [dx, dy] = [Math.abs(point.x - previous.x), Math.abs(point.y - previous.y)]
    return length += props.curve === 'step' ? dx + dy : Math.hypot(dx, dy)
  })
  return lengths.map(at => part >= 1 || (part > 0 && at <= part * length))
}

function locate(x: number, y: number): number | null {
  const inLabels = named.value && x > box.value.right + 6
  const distances = drawing.value.map((line, s) => Math.abs((inLabels ? line.labelY : heightAt(joined(points.value[s]!), x)) - y))
  const closest = nearest(distances, 0)
  near.value = lines.value.length > 1 && closest !== null && distances[closest]! <= (inLabels ? LABEL_GAP / 2 : 16) ? closest : null
  return nearest(rows.value.map((_, i) => toX.value(i)), x)
}
const tip = computed(() => {
  const i = active.value
  if (range.value) {
    // Comparing: what changed between the two points, from left to right.
    const [from, to] = [...range.value].sort((a, b) => a - b) as [number, number]
    if (!rows.value[to]) return null
    const ends = points.value.flatMap(line => [line[from]!.y, line[to]!.y]).filter(Number.isFinite)
    return {
      x: toX.value(range.value[1]), y: Math.min(box.value.bottom, ...ends), title: `${names.value[from]} – ${names.value[to]}`,
      rows: lines.value.map((line, s) => ({ label: line.label, color: line.color, value: changeText(amounts.value[s]![from]!, amounts.value[s]![to]!, props.format ?? formatNumber) })),
    }
  }
  const row = i === null ? undefined : rows.value[i]
  if (i === null || !row) return null
  const ys = points.value.map(line => line[i]!.y).filter(Number.isFinite)
  const own = near.value === null ? undefined : points.value[near.value]?.[i]?.y
  return {
    x: toX.value(i), y: Number.isFinite(own) ? own! : ys.length > 0 ? Math.min(...ys) : box.value.top, title: isForecast(i) ? `${names.value[i]} · ${props.forecastLabel}` : names.value[i],
    rows: lines.value.map(line => ({ label: line.label, color: line.color, value: show(valueOf(row, line.key)) })),
  }
})
const joinedFor = (line: ChartPoint[]) => props.gaps === 'connect' ? joined(line) : line
const hoverLines = computed(() => active.value === null
  ? []
  : lines.value.map((line, i) => ({
      points: joined(points.value[i]!), color: line.color, dimmed: highlighted.value !== null && highlighted.value !== i,
      d: progress.value === 1 ? linePath(joinedFor(points.value[i]!), props.curve) : undefined,
    })))

const xOf = (name: string | number) => {
  const i = names.value.indexOf(String(name))
  return i === -1 ? undefined : toX.value(i)
}
const trends = computed(() => props.trend
  ? lines.value.flatMap((line, s) => {
      const trend = trendOf(amounts.value[s]!)
      const place = (onRight.value[s] ? toRightY : toY).value
      return trend ? [{ from: place(trend.from), to: place(trend.to), color: line.color, dimmed: highlighted.value !== null && highlighted.value !== s }] : []
    })
  : [])
const valueLabels = computed(() => props.values ? restPoints.value.map((line, s) => ({ points: line, texts: amounts.value[s]!.map(show) })) : [])
const notePlaces = computed(() => props.notes.flatMap((note) => {
  const s = Math.max(0, props.series.findIndex(line => line.key === note.series))
  const point = points.value[s]?.[names.value.indexOf(note.at)]
  return point ? [{ ...point, text: note.text, color: lines.value[s]!.color }] : []
}))
const rangePlaces = computed<[number, number] | null>(() => range.value && [toX.value(range.value[0]), toX.value(range.value[1])])
const table = computed(() => ({
  columns: [props.x, ...lines.value.map(line => line.label)],
  rows: rows.value.map((row, i) => [names.value[i]!, ...lines.value.map(line => show(valueOf(row, line.key)))]),
}))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused" v-model:range="range"
    class="remco-line-chart" :class="{ 'has-end-labels': endLabelsFit }" :label :height :table :tip :locate :xs="rows.map((_, i) => toX(i))" :count="rows.length" :duration :start :select :loading
    :legend="legend && lines.length > 1 ? lines.map(line => ({ label: line.label, color: line.color, shape: 'line' })) : []"
    @keydown="near = null"
  >
    <ChartBehind v-bind="box" :background :bands :to-y="toY" :x-of="xOf" />
    <ChartAxes v-bind="box" :tip :width :x="xTicks" :y="yTicks" :y-right="yRight" :lines="gridLines" :grid="grid ? 'y' : 'none'" :baseline="zeroLine" />
    <defs v-if="forecastFrom !== null">
      <clipPath :id="`${id}-known`"><rect x="0" y="-20" :width="forecastFrom" :height="height + 40" /></clipPath>
      <clipPath :id="`${id}-forecast`"><rect :x="forecastFrom" y="-20" :width="Math.max(0, width - forecastFrom)" :height="height + 40" /></clipPath>
    </defs>
    <line v-if="referenceLabel" class="reference" :x1="box.left" :x2="box.right" :y1="toY(smooth[2]!)" :y2="toY(smooth[2]!)" />

    <g v-for="(line, i) in drawing" :key="i" class="series" :class="{ 'is-dimmed': highlighted !== null && highlighted !== i }">
      <path v-for="(bridge, b) in line.bridges" :key="`bridge-${b}`" class="bridge appears" :class="{ 'is-in': bridge.shown }" :d="bridge.d" :stroke="line.color" />
      <template v-for="(part, p) in line.parts" :key="p">
        <path
          v-if="!part.single && forecastFrom !== null" class="line is-forecast appears" :class="{ 'is-in': line.done === 1 }"
          :d="part.d" :stroke="line.color" :clip-path="`url(#${id}-forecast)`"
        />
        <path
          v-if="!part.single" class="line" :class="{ 'is-calm': tip && progress === 1 && (highlighted === null || highlighted === i) }" :d="part.d" :stroke="line.color" pathLength="1"
          :stroke-dasharray="progress < 1 ? `${part.part} 1` : undefined" :visibility="part.part > 0 ? undefined : 'hidden'" :clip-path="forecastFrom !== null ? `url(#${id}-known)` : undefined"
        />
        <template v-if="part.single || withDots">
          <circle
            v-for="(isPassed, j) in passed(part.points, part.part)" :key="j" class="dot appears" :class="{ 'is-in': isPassed }"
            :cx="part.points[j]!.x" :cy="part.points[j]!.y" r="5" :fill="line.color"
          />
        </template>
      </template>

      <g v-if="line.pen" class="pen" :style="{ offsetPath: `path('${line.pen.d}')`, offsetDistance: `${line.pen.part * 100}%` }">
        <circle class="glow" r="13" :fill="line.color" />
        <circle class="dot" r="5" :fill="line.color" />
      </g>
      <template v-if="line.end">
        <circle v-if="line.done === 1 && played" class="glow landed" :cx="line.end.x" :cy="line.end.y" r="13" :fill="line.color" />
        <circle v-if="line.done === 1" class="dot end" :cx="line.end.x" :cy="line.end.y" r="5" :fill="line.color" />
        <g v-if="named" class="end-label appears" :class="{ 'is-in': line.done === 1 }">
          <line
            v-if="Math.abs(line.labelY - line.end.y) > 5 || line.end.x < box.right - 1"
            class="leader" :x1="line.end.x + 6" :y1="line.end.y" :x2="box.right + 11" :y2="line.labelY"
          />
          <text :x="box.right + 14" :y="line.labelY" dy="0.35em">{{ line.label }}</text>
        </g>
      </template>
    </g>

    <text v-if="referenceLabel" class="reference-label" :x="referenceLabel.x" :y="toY(smooth[2]!) + referenceLabel.dy" :text-anchor="referenceLabel.anchor">
      <tspan v-if="referenceLabel.name" class="muted">{{ `${referenceLabel.name} ` }}</tspan>{{ referenceLabel.number }}
    </text>
    <ChartHover :top="box.top" :bottom="box.bottom" :width :label="tip?.title" :lines="hoverLines" :curve :reach="Math.max(24, (box.right - box.left) / Math.max(1, rows.length - 1))" />
    <ChartFront v-bind="box" :trends :values="valueLabels" :notes="notePlaces" :range="rangePlaces" :ready="progress === 1" />
    <template v-if="brush && data.length > 2" #below>
      <ChartBrush
        v-model:range="zoom" v-model:dragging="zooming" :left="box.left" :right="width - box.right" :names="data.map(row => String(row[x] ?? ''))"
        :lines="lines.map(line => ({ color: line.color, values: data.map(row => valueOf(row, line.key)) }))"
      />
    </template>
  </ChartFrame>
</template>

<style scoped>
/* A container, so the server's HTML already shows the names in the right place. */
.remco-line-chart {
  container-type: inline-size;
  box-sizing: border-box;
  width: 100%;
}

@container (min-width: 480px) {
  .has-end-labels :deep(.legend) {
    display: none;
  }
}

.series,
.line {
  transition: opacity 0.35s ease;
}

.is-dimmed {
  opacity: 0.2;
}

/* The part around the mouse stays bright. */
.line.is-calm {
  opacity: 0.5;
}

.line {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.bridge {
  stroke-width: 2;
  stroke-dasharray: 1 6;
  stroke-linecap: round;
}

.line.is-forecast {
  stroke-dasharray: 5 6;
}

.leader {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
}

.reference {
  stroke: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  stroke-dasharray: 2 5;
  stroke-linecap: round;
}

.reference-label {
  fill: currentcolor;
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 4;
  stroke-linejoin: round;
  paint-order: stroke;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.muted {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
}

.dot {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
}

.pen {
  offset-rotate: 0deg;
}

.glow {
  opacity: 0.22;
}

.landed {
  opacity: 0;
  transform-box: fill-box;
  transform-origin: center;
  animation: land 0.7s ease-out;
}

@keyframes land {
  from { opacity: 0.22; }
  to { opacity: 0; transform: scale(1.7); }
}

.end-label text {
  fill: currentcolor;
  font-size: 13px;
}

/* Only a transition on the way in: before the entrance they hide at once. */
.appears {
  opacity: 0;
}

.end-label.appears {
  transform: translateX(-8px);
}

.appears.is-in {
  opacity: 1;
  transform: none;
  transition: opacity 0.45s ease-out, transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1);
}

@media (prefers-reduced-motion: reduce) {
  .appears.is-in {
    transition: none;
  }
}
</style>
