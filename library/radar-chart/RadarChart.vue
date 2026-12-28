<script setup lang="ts">
import { computed, ref } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { enter, formatCompact, formatNumber, labelWidth, linear, niceScale, onCircle } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'
import { radarLayout, radarShape, ringsTo } from './radar'

const props = withDefaults(defineProps<{
  /** One object per axis, such as { skill: 'Balance', a: 80, b: 60 }. null leaves a gap. */
  data: Array<Record<string, string | number | null>>
  /** The key with the name of the axis. */
  x: string
  series: Array<{ key: string, label?: string, color?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  shape?: 'polygon' | 'circle'
  /** The value at the outer edge. 0 picks a round number above the highest value. */
  max?: number
  rings?: number
  /** How strongly the shapes are filled, in %. */
  fill?: number
  dots?: boolean
  grid?: boolean
  legend?: boolean
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), { height: 380, shape: 'polygon', max: 0, rings: 4, fill: 12, dots: true, grid: true, legend: true, loading: false, duration: 1.2, start: 85, format: undefined })

const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)

const count = computed(() => props.data.length)
const names = computed(() => props.data.map(row => String(row[props.x] ?? '')))
const lines = computed(() => props.series.map((line, i) => ({ ...line, label: line.label ?? line.key, color: chartColor(i, line.color) })))
const valueOf = (row: Record<string, string | number | null>, key: string) => Number.isFinite(row[key]) ? row[key] as number : Number.NaN
// One long list, axis by axis: with an extra axis, the others keep their place.
const values = computed(() => props.data.flatMap(row => props.series.map(line => valueOf(row, line.key))))
const known = computed(() => values.value.filter(Number.isFinite))
const ticks = computed(() => {
  const low = Math.min(0, ...known.value)
  const high = Math.max(0, ...known.value)
  if (props.max > 0 && low === 0 && high <= props.max) return ringsTo(props.max, props.rings)
  return niceScale(low, Math.max(high, props.max), props.rings).ticks
})
const smooth = useSmooth(() => [ticks.value[0]!, ticks.value.at(-1)!, ...values.value])

// One or two axes have no area between them. Those become lines from the centre on a round grid.
const flat = computed(() => count.value < 3)
const round = computed(() => flat.value || props.shape === 'circle')
const layout = computed(() => radarLayout(names.value, width.value, props.height, round.value))
const toRadius = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [0, layout.value.radius]))
const at = (axis: number, radius: number) => onCircle(layout.value.cx, layout.value.cy, radius, axis / Math.max(1, count.value))

const spokes = computed(() => props.data.map((_, i) => at(i, layout.value.radius)))
const gridRings = computed(() => ticks.value.map(value => ({ value, radius: Math.max(0, toRadius.value(value)) })).filter(({ radius }) => radius > 0.5)
  .map(ring => ({ ...ring, zero: ring.value === 0, points: props.data.map((_, i) => at(i, ring.radius)).map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ') })))
// From the outside in: at most three, and only as many as have room.
const numbers = computed(() => {
  if (known.value.length === 0) return []
  const step = Math.max(1, Math.ceil(gridRings.value.length / 3), Math.ceil(24 * gridRings.value.length / Math.max(1, layout.value.radius)))
  return [...gridRings.value].reverse().filter((_, i) => i % step === 0).map(ring => ({ ...at(0, ring.radius), text: formatCompact(ring.value) }))
})

/** How far one point has unfolded. Clockwise, and every next shape a little later. */
const opened = (axis: number, line: number) => enter(progress.value, axis + line * 1.5, count.value + Math.max(0, lines.value.length - 1) * 1.5, 0.5)
const shapes = computed(() => lines.value.map((line, s) => {
  const aside = flat.value ? (s - (lines.value.length - 1) / 2) * 14 : 0
  const points = props.data.map((_, i) => {
    const open = opened(i, s)
    const { x, y } = at(i, toRadius.value(smooth.value[2 + i * lines.value.length + s]!) * open)
    return { x: x + aside, y, open }
  })
  const from = at(0, 0)
  const zero = toRadius.value(0)
  // Starts 2px from zero, so two lines that go opposite ways stay apart.
  const start = (i: number, open: number) => {
    const length = toRadius.value(smooth.value[2 + i * lines.value.length + s]!) - zero
    return at(i, (zero + Math.sign(length) * Math.min(3, Math.abs(length))) * open)
  }
  const paths = flat.value
    ? { area: '', line: points.map((point, i) => Number.isFinite(point.y) ? `M${from.x + aside},${start(i, point.open).y.toFixed(2)}L${point.x.toFixed(2)},${point.y.toFixed(2)}` : '').join('') }
    : radarShape(points, from.x, from.y)
  // A point between two gaps has no line, so it needs its dot.
  const alone = (i: number) => flat.value || ![i - 1, i + 1].some(j => Number.isFinite(points[(j + points.length) % points.length]!.y))
  return { ...line, ...paths, dots: points.map((point, i) => ({ ...point, i })).filter(({ y, i }) => Number.isFinite(y) && (props.dots || i === active.value || alone(i))) }
}))

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
function locate(x: number, y: number): number | null {
  if (count.value === 0) return null
  const [dx, dy] = [x - layout.value.cx, y - layout.value.cy]
  // In the very centre every axis is equally near.
  if (Math.hypot(dx, dy) < 6) return active.value
  const turn = Math.atan2(dy, dx) / Math.PI / 2 + 1.25
  return Math.round(turn % 1 * count.value) % count.value
}
const tip = computed(() => {
  const i = active.value
  const row = i === null ? undefined : props.data[i]
  if (i === null || !row) return null
  const rows = lines.value.map(line => ({ label: line.label, color: line.color, value: show(valueOf(row, line.key)) }))
  const radii = lines.value.map(line => toRadius.value(valueOf(row, line.key))).filter(Number.isFinite)
  const { x, y } = at(i, radii.length > 0 ? Math.max(...radii) : layout.value.radius)
  // The frame opens the tooltip towards the middle, on top of the shapes. With
  // enough room, move it to the outside: its far edge ends 14px before `x`.
  const wide = 26 + Math.max(labelWidth([names.value[i]!], 12), ...rows.map(line => 28 + labelWidth([`${line.value}${line.label}`], 12)))
  if (x > width.value / 2 + 1 && x + 14 + wide <= width.value) return { x: x + 28 + wide, y, title: names.value[i], rows }
  if (x < width.value / 2 - 1 && x - 14 - wide >= 0) return { x: x - 28 - wide, y, title: names.value[i], rows }
  return { x, y, title: names.value[i], rows }
})
const table = computed(() => ({
  columns: [props.x, ...lines.value.map(line => line.label)],
  rows: props.data.map((row, i) => [names.value[i]!, ...lines.value.map(line => show(valueOf(row, line.key)))]),
}))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
    class="remco-radar-chart" :label :height :table :tip :locate :count :duration :start :loading placeholder="circle"
    :legend="legend && lines.length > 1 ? lines.map(line => ({ label: line.label, color: line.color, shape: 'line' })) : []"
  >
    <g v-if="grid" class="rings">
      <template v-for="ring in gridRings" :key="ring.value">
        <circle v-if="round" class="ring" :class="{ 'is-zero': ring.zero }" :cx="layout.cx" :cy="layout.cy" :r="ring.radius" />
        <polygon v-else class="ring" :class="{ 'is-zero': ring.zero }" :points="ring.points" />
      </template>
      <line v-for="(end, i) in spokes" :key="i" class="spoke" :x1="layout.cx" :y1="layout.cy" :x2="end.x" :y2="end.y" />
    </g>
    <line v-for="(end, i) in spokes" :key="`active-${i}`" class="active-spoke" :class="{ 'is-shown': active === i }" :x1="layout.cx" :y1="layout.cy" :x2="end.x" :y2="end.y" />
    <g v-for="(shape, s) in shapes" :key="shape.key" class="shape" :class="{ 'is-dimmed': focused !== null && focused !== s }">
      <path v-if="shape.area" class="area" :d="shape.area" :fill="shape.color" :fill-opacity="Math.min(100, Math.max(0, fill)) / 100" />
      <path class="line" :d="shape.line" :stroke="shape.color" />
    </g>
    <!-- Above every shape, so a filled area never covers a dot. -->
    <g v-for="(shape, s) in shapes" :key="shape.key" class="shape" :class="{ 'is-dimmed': focused !== null && focused !== s }">
      <circle
        v-for="dot in shape.dots" :key="dot.i" class="dot" :cx="dot.x" :cy="dot.y" :fill="shape.color"
        :r="(dot.i === active ? 6.5 : 5) * Math.min(1, dot.open * 2)" :opacity="Math.min(1, dot.open * 4)"
      />
    </g>
    <g v-if="grid" class="numbers">
      <text v-for="number in numbers" :key="number.text" :x="number.x + 9" :y="number.y" dy="0.35em">{{ number.text }}</text>
    </g>
    <text v-for="(name, i) in layout.names" :key="i" class="name" :class="{ 'is-active': active === i }" :text-anchor="name.anchor">
      <tspan v-for="(line, j) in name.lines" :key="j" :x="name.x" :y="name.y + j * 15">{{ line }}</tspan>
    </text>
  </ChartFrame>
</template>

<style scoped>
.ring,
.spoke {
  fill: none;
  stroke: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
}

.ring.is-zero,
.active-spoke {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
}

.active-spoke {
  opacity: 0;
  transition: opacity 0.35s ease;
}

.active-spoke.is-shown {
  opacity: 1;
}

.shape {
  transition: opacity 0.35s ease;
}

.is-dimmed {
  opacity: 0.2;
}

.line {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.dot {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
  transition: r 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
}

text {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
}

.name {
  transition: fill 0.3s ease;
}

.name.is-active {
  fill: var(--remco-chart-ink, currentcolor);
}

/* An edge in the background colour keeps the numbers readable on top of a shape. */
.numbers text {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 3;
  stroke-linejoin: round;
  paint-order: stroke;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
</style>
