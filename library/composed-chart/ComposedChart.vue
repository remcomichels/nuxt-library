<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartHover from '../_shared/ChartHover.vue'
import { enter, formatCompact, formatNumber, labelWidth, linear, linePath, nearest, niceScale, pickLabels } from '../_shared/chart'
import type { ChartLegendItem, ChartPoint } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'

type Row = Record<string, string | number | null>

const props = withDefaults(defineProps<{
  /** One object per group, such as { month: 'Jan', made: 120, sold: 90 }. null leaves a gap. */
  data: Row[]
  /** The key with the text for below the chart. */
  x: string
  /** Everything shares one scale, so every series needs the same unit. */
  series: Array<{ key: string, label?: string, color?: string, type: 'bar' | 'line' | 'area' }>
  /** What the chart shows, for screen readers. */
  label: string
  target?: number
  targetLabel?: string
  barWidth?: number
  points?: boolean
  height?: number
  curve?: 'smooth' | 'straight' | 'step'
  grid?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  target: undefined, targetLabel: 'Target', barWidth: 24, points: true, height: 320, curve: 'smooth',
  grid: true, legend: true, duration: 1.8, start: 85, format: undefined,
})

const id = useId()
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)

const names = computed(() => props.data.map(row => String(row[props.x] ?? '')))
const marks = computed(() => props.series.map((mark, index) => ({ ...mark, index, label: mark.label ?? mark.key, color: chartColor(index, mark.color) })))
const bars = computed(() => marks.value.filter(mark => mark.type === 'bar'))
const lines = computed(() => marks.value.filter(mark => mark.type !== 'bar'))
const hasTarget = computed(() => Number.isFinite(props.target))
const valueOf = (row: Row, key: string) => Number.isFinite(row[key]) ? row[key] as number : Number.NaN

const scale = computed(() => {
  const known = props.data.flatMap(row => props.series.map(mark => valueOf(row, mark.key))).filter(Number.isFinite)
  if (hasTarget.value) known.push(props.target!)
  // Not Math.min(...known): that fails on very long lists.
  return niceScale(known.reduce((a, b) => Math.min(a, b), 0), known.reduce((a, b) => Math.max(a, b), 0))
})
// Row by row, so a longer or shorter list keeps every value with its own mark.
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, hasTarget.value ? props.target! : Number.NaN,
  ...props.data.flatMap(row => props.series.map(mark => valueOf(row, mark.key))),
])
const smoothValue = (row: number, mark: number) => smooth.value[3 + row * props.series.length + mark] ?? Number.NaN

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
const shorten = (text: string, room: number) => {
  const most = Math.max(2, Math.floor(room / labelWidth(['x'], 12)))
  return text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text
}

// The target has its own column on the right, so its text never lies on a mark.
const targetText = computed(() => {
  if (!hasTarget.value) return null
  const room = Math.max(56, width.value * 0.18)
  const full = show(props.target!)
  const number = labelWidth([full]) <= room ? full : formatCompact(props.target!)
  const nameFits = labelWidth([props.targetLabel]) <= room
  // A name that is too long moves to the legend, if there is one.
  const name = nameFits ? props.targetLabel : props.legend ? '' : shorten(props.targetLabel, room)
  return { name, number, inLegend: !nameFits, width: labelWidth([name, number]) }
})

const box = computed(() => ({
  left: labelWidth(scale.value.ticks.map(formatCompact)) + 14, right: width.value - (targetText.value ? targetText.value.width + 14 : 2), top: 14, bottom: props.height - 34,
}))
const slot = computed(() => Math.max(0, box.value.right - box.value.left) / Math.max(1, props.data.length))
const middle = (i: number) => box.value.left + slot.value * (i + 0.5)
const toY = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [box.value.bottom, box.value.top]))
const zero = computed(() => toY.value(0))
const targetY = computed(() => hasTarget.value ? toY.value(smooth.value[2]!) : Number.NaN)

// The entrance: the bars grow in the first part, the lines cross them in the second.
const hasBars = computed(() => bars.value.length > 0 && props.data.length > 0)
const barsIn = computed(() => hasBars.value && lines.value.length > 0 ? progress.value / 0.55 : progress.value)
const linesIn = computed(() => hasBars.value ? (progress.value - 0.45) / 0.55 : progress.value)

const barSize = computed(() => {
  const count = Math.max(1, bars.value.length)
  const room = slot.value > 6 ? Math.min(slot.value * 0.72, slot.value - 2) : slot.value * 0.6
  const gap = count > 1 ? Math.min(2, room / count / 2) : 0
  return { gap, thick: Math.max(0.1, Math.min(24, Math.max(1, props.barWidth), (room - gap * (count - 1)) / count)) }
})
/** All bars of one series as one shape: that stays quick with hundreds of rows. */
const barPaths = computed(() => bars.value.map((mark, b) => {
  const { gap, thick } = barSize.value
  const offset = b * (thick + gap) - (bars.value.length * (thick + gap) - gap) / 2
  return props.data.map((_, i) => {
    const grown = enter(barsIn.value, i, props.data.length, 0.5)
    return barPath(middle(i) + offset, thick, zero.value, zero.value + (toY.value(smoothValue(i, mark.index)) - zero.value) * grown)
  }).join('')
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

const linePoints = computed(() => lines.value.map(mark => props.data.map((_, i) => ({ x: middle(i), y: toY.value(smoothValue(i, mark.index)) }))))
const linePaths = computed(() => linePoints.value.map(points => linePath(points, props.curve)))
/** The line, closed along zero. Every gap starts a new shape. */
const areaPaths = computed(() => linePoints.value.map((points, i) => {
  if (lines.value[i]!.type !== 'area') return ''
  const runs: ChartPoint[][] = [[]]
  for (const point of points) {
    if (Number.isFinite(point.y)) runs.at(-1)!.push(point)
    else runs.push([])
  }
  return runs.filter(run => run.length > 1).map(run => `${linePath(run, props.curve)}V${round(zero.value)}H${round(run[0]!.x)}Z`).join('')
}))
/** How far each line has crossed the chart. 20px past the last point, so its dot can grow too. */
const wipes = computed(() => lines.value.map((_, i) => {
  const from = middle(0) - 6
  return from + (middle(props.data.length - 1) + 20 - from) * enter(linesIn.value, i, lines.value.length, 0.75)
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
const yTicks = computed(() => scale.value.ticks.map(value => ({ at: toY.value(value), label: formatCompact(value) })))

const locate = (x: number) => nearest(props.data.map((_, i) => middle(i)), x)
const tip = computed(() => {
  const i = active.value
  const row = i === null ? undefined : props.data[i]
  if (i === null || !row) return null
  const highest = Math.min(...marks.value.map(mark => toY.value(smoothValue(i, mark.index))).filter(Number.isFinite), zero.value)
  return {
    x: middle(i), y: highest, title: names.value[i],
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
  rows: props.data.map((row, i) => [
    names.value[i]!, ...marks.value.map(mark => show(valueOf(row, mark.key))), ...(hasTarget.value ? [show(props.target!)] : []),
  ]),
}))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
    class="remco-composed-chart" :label :height :table :tip :locate :count="data.length" :duration :start :legend="legendItems"
  >
    <defs v-if="progress < 1">
      <clipPath v-for="(line, i) in lines" :id="`${id}-${i}`" :key="line.index">
        <rect x="0" y="-10" :width="wipes[i]" :height="height + 20" />
      </clipPath>
    </defs>
    <ChartHover :x="tip ? tip.x : null" :top="box.top" :bottom="box.bottom" :width :lines="[]" :band="Math.max(slot, 2)" />
    <ChartAxes v-bind="box" :tip :width :x="xTicks" :y="yTicks" :grid="grid ? 'y' : 'none'" />
    <template v-for="(line, i) in lines" :key="line.index">
      <path
        v-if="areaPaths[i]" class="area" :class="{ 'is-dimmed': isDimmed(line.index) }" :d="areaPaths[i]" :fill="line.color"
        :clip-path="progress < 1 ? `url(#${id}-${i})` : undefined"
      />
    </template>
    <path v-for="(bar, i) in bars" :key="bar.index" class="bars" :class="{ 'is-dimmed': isDimmed(bar.index) }" :d="barPaths[i]" :fill="bar.color" />
    <line class="base" :x1="box.left" :x2="box.right" :y1="zero" :y2="zero" />
    <g v-if="targetText && Number.isFinite(targetY)" class="target" :class="{ 'is-dimmed': isDimmed(marks.length) }">
      <line :x1="box.left" :x2="box.left + (box.right - box.left) * enter(progress, 0, 2, 0.6)" :y1="targetY" :y2="targetY" />
      <text v-if="targetText.name" class="target-name" :x="box.right + 8" :y="targetY - 3">{{ targetText.name }}</text>
      <text :x="box.right + 8" :y="targetY" :dy="targetText.name ? '1em' : '0.35em'">{{ targetText.number }}</text>
    </g>
    <g v-for="(line, i) in lines" :key="line.index" class="line" :class="{ 'is-dimmed': isDimmed(line.index) }">
      <g :clip-path="progress < 1 ? `url(#${id}-${i})` : undefined">
        <path class="edge" :d="linePaths[i]" />
        <path :d="linePaths[i]" :stroke="line.color" />
      </g>
      <template v-for="(point, j) in linePoints[i]" :key="j">
        <circle
          v-if="Number.isFinite(point.y) && showPoints && line.type === 'line'"
          :cx="point.x" :cy="point.y" :r="4 * grown(i, point.x)" :fill="line.color"
        />
      </template>
    </g>
    <ChartHover
      :x="tip ? tip.x : null" :top="box.top" :bottom="box.bottom" :width :label="tip?.title" :cross="false" :curve
      :lines="lines.map((line, i) => ({ points: linePoints[i]!, color: line.color, dimmed: isDimmed(line.index) }))"
    />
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
  transition: opacity 0.2s ease;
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
