<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartHover from '../_shared/ChartHover.vue'
import { curveAt, formatCompact, formatNumber, labelWidth, linear, linePath, nearest, niceScale, pickLabels } from '../_shared/chart'
import type { ChartCurve, ChartPoint, ChartTick } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'

const props = withDefaults(defineProps<{
  /** One object per point, such as { month: 'Jan', visitors: 120 }. null leaves a gap. */
  data: Array<Record<string, string | number | null>>
  /** The key with the text for below the chart. */
  x: string
  series: Array<{ key: string, label?: string, color?: string }>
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
  grid?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  height: 320, curve: 'natural', endLabels: true, dots: false, zero: true, reference: undefined,
  grid: true, legend: true, duration: 1.6, start: 85, format: undefined,
})

/** From this width there is room for end labels. The same number is in the CSS below. */
const WIDE = 480
const LABEL_GAP = 18

const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
/** The line right under the pointer. */
const near = ref<number | null>(null)
const highlighted = computed(() => focused.value ?? near.value)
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

const names = computed(() => props.data.map(row => String(row[props.x] ?? '')))
const lines = computed(() => props.series.map((line, i) => ({ ...line, label: line.label ?? line.key, color: chartColor(i, line.color) })))
const valueOf = (row: Record<string, string | number | null>, key: string) => typeof row[key] === 'number' ? row[key] : Number.NaN
/** Per line, the value of every row. NaN where there is none. */
const values = computed(() => props.series.map(line => props.data.map(row => valueOf(row, line.key))))
const goal = computed(() => props.reference && Number.isFinite(props.reference.value) ? props.reference.value : Number.NaN)

const scale = computed(() => {
  const known = [...values.value.flat(), goal.value, props.zero ? 0 : Number.NaN].filter(Number.isFinite)
  return known.length > 0 ? niceScale(known.reduce((a, b) => Math.min(a, b)), known.reduce((a, b) => Math.max(a, b))) : niceScale(0, 0)
})
const tickLabels = computed(() => {
  // More digits when steps are so small that two of them would read the same.
  const digits = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 12 })
  const exact = (value: number) => digits.format(value).replace('-', '−')
  const { ticks } = scale.value
  return [formatCompact, formatNumber].map(format => ticks.map(format)).find(labels => new Set(labels).size === labels.length) ?? ticks.map(exact)
})

// Names at the end of the lines. Whether they fit in the height doesn't depend
// on the width, so the server already knows. The CSS checks the width.
const endLabelWidth = computed(() => labelWidth(lines.value.map(line => line.label), 13))
const endLabelsFit = computed(() => props.endLabels && lines.value.length > 1 && endLabelWidth.value <= 150 && lines.value.length * LABEL_GAP <= props.height - 44)
const named = computed(() => endLabelsFit.value && width.value >= WIDE)

const box = computed(() => ({
  left: labelWidth(tickLabels.value) + 14, right: width.value - (named.value ? endLabelWidth.value + 18 : 12), top: 10, bottom: props.height - 34,
}))
const toX = computed(() => linear([0, props.data.length - 1], [box.value.left, box.value.right]))

// The scale, the reference line and then row after row. Every row has at least
// eight places, so a line or row more or less doesn't mix up the others.
const places = computed(() => Math.max(8, props.series.length))
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, goal.value,
  ...props.data.flatMap((_, i) => Array.from({ length: places.value }, (_, s) => values.value[s]?.[i] ?? Number.NaN)),
])
const toY = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [box.value.bottom, box.value.top]))
const points = computed<ChartPoint[][]>(() => lines.value.map((_, s) => props.data.map((_, i) => ({ x: toX.value(i), y: toY.value(smooth.value[3 + i * places.value + s]!) }))))
/** Where everything is once it has stopped gliding. */
const restY = computed(() => linear([scale.value.min, scale.value.max], [box.value.bottom, box.value.top]))
const restPoints = computed<ChartPoint[][]>(() => values.value.map(line => line.map((value, i) => ({ x: toX.value(i), y: restY.value(value) }))))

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
const yTicks = computed(() => {
  const ticks: ChartTick[] = []
  scale.value.ticks.forEach((value, i) => {
    // While the scale glides, labels can be on top of each other or outside the chart.
    const at = toY.value(value)
    const previous = ticks.at(-1)
    if (at < box.value.top - 1 || at > box.value.bottom + 1 || (previous && previous.at - at < 14)) return
    ticks.push({ at, label: tickLabels.value[i]! })
  })
  return ticks
})
const zeroLine = computed(() => {
  const at = toY.value(0)
  return scale.value.min <= 0 && scale.value.max >= 0 && at >= box.value.top && at <= box.value.bottom ? at : undefined
})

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
  const wanted = values.value.map(line => restY.value(line[lastOf(line)] ?? Number.NaN))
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
  const row = values.value[s]!
  const first = row.findIndex(Number.isFinite)
  const last = lastOf(row)
  const done = drawn(s)
  const pen = first + done * (last - first)
  const pieces: Array<{ from: number, to: number }> = []
  row.forEach((value, i) => {
    if (!Number.isFinite(value)) return
    if (pieces.at(-1)?.to === i - 1) pieces.at(-1)!.to = i
    else pieces.push({ from: i, to: i })
  })
  const parts = pieces.map(({ from, to }) => {
    const own = points.value[s]!.slice(from, to + 1)
    const part = from === to ? Number(done > 0 && pen >= from) : clamp((pen - from) / (to - from), 0, 1)
    return { points: own, d: linePath(own, props.curve), part, single: from === to }
  })
  return { ...line, parts, done, end: points.value[s]![last], labelY: labelY(s), pen: done > 0 && done < 1 ? parts.findLast(({ part }) => part > 0) : undefined }
}))

const withDots = computed(() => props.dots && (box.value.right - box.value.left) / Math.max(1, props.data.length - 1) >= 14)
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
  const distances = drawing.value.map((line, s) => Math.abs((inLabels ? line.labelY : heightAt(points.value[s]!, x)) - y))
  const closest = nearest(distances, 0)
  near.value = lines.value.length > 1 && closest !== null && distances[closest]! <= (inLabels ? LABEL_GAP / 2 : 16) ? closest : null
  return nearest(props.data.map((_, i) => toX.value(i)), x)
}
const tip = computed(() => {
  const i = active.value
  const row = i === null ? undefined : props.data[i]
  if (i === null || !row) return null
  const ys = points.value.map(line => line[i]!.y).filter(Number.isFinite)
  const own = near.value === null ? undefined : points.value[near.value]?.[i]?.y
  return {
    x: toX.value(i), y: Number.isFinite(own) ? own! : ys.length > 0 ? Math.min(...ys) : box.value.top, title: names.value[i],
    rows: lines.value.map(line => ({ label: line.label, color: line.color, value: show(valueOf(row, line.key)) })),
  }
})
const hoverLines = computed(() => active.value === null
  ? []
  : lines.value.map((line, i) => ({
      points: points.value[i]!, color: line.color, dimmed: highlighted.value !== null && highlighted.value !== i,
      d: progress.value === 1 ? linePath(points.value[i]!, props.curve) : undefined,
    })))
const table = computed(() => ({
  columns: [props.x, ...lines.value.map(line => line.label)],
  rows: props.data.map((row, i) => [names.value[i]!, ...lines.value.map(line => show(valueOf(row, line.key)))]),
}))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
    class="remco-line-chart" :class="{ 'has-end-labels': endLabelsFit }" :label :height :table :tip :locate :xs="data.map((_, i) => toX(i))" :count="data.length" :duration :start
    :legend="legend && lines.length > 1 ? lines.map(line => ({ label: line.label, color: line.color, shape: 'line' })) : []"
    @keydown="near = null"
  >
    <ChartAxes v-bind="box" :tip :width :x="xTicks" :y="yTicks" :grid="grid ? 'y' : 'none'" :baseline="zeroLine" />
    <line v-if="referenceLabel" class="reference" :x1="box.left" :x2="box.right" :y1="toY(smooth[2]!)" :y2="toY(smooth[2]!)" />

    <g v-for="(line, i) in drawing" :key="i" class="series" :class="{ 'is-dimmed': highlighted !== null && highlighted !== i }">
      <template v-for="(part, p) in line.parts" :key="p">
        <path
          v-if="!part.single" class="line" :class="{ 'is-calm': tip && progress === 1 && (highlighted === null || highlighted === i) }" :d="part.d" :stroke="line.color" pathLength="1"
          :stroke-dasharray="progress < 1 ? `${part.part} 1` : undefined" :visibility="part.part > 0 ? undefined : 'hidden'"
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
    <ChartHover :top="box.top" :bottom="box.bottom" :width :label="tip?.title" :lines="hoverLines" :curve :reach="Math.max(24, (box.right - box.left) / Math.max(1, data.length - 1))" />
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
