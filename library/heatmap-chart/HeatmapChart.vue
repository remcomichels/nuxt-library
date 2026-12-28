<script setup lang="ts">
import { computed, ref } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { formatCompact, formatNumber, labelWidth, niceScale, pickLabels } from '../_shared/chart'

const props = withDefaults(defineProps<{
  /** One object per cell. A cell without a value, or that isn't in the list, is missing. */
  data: Array<{ x: string | number, y: string | number, value: number | null }>
  /** The columns from left to right. Without it: in the order of the data. */
  columns?: Array<string | number>
  /** The rows from top to bottom. Without it: in the order of the data. */
  rows?: Array<string | number>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  /** Values below it get a second colour. */
  middle?: number
  min?: number
  max?: number
  radius?: number
  values?: boolean
  missing?: string
  legend?: boolean
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  columns: undefined, rows: undefined, height: 320, middle: undefined, min: undefined, max: undefined, radius: 3,
  values: false, missing: 'No data', legend: true, loading: false, duration: 1.6, start: 85, format: undefined,
})

const width = ref(640)
const active = ref<number | null>(null)
// The cells are drawn once. CSS plays the entrance, so nothing renders per frame.
const stage = ref<'waiting' | 'entering' | 'done'>('done')
function onProgress(progress: number): void {
  stage.value = progress >= 1 ? 'done' : progress > 0 ? 'entering' : 'waiting'
}

const known = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const round = (value: number) => Math.round(value * 100) / 100
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

const columnNames = computed(() => [...new Set((props.columns ?? props.data.map(cell => cell.x)).map(String))])
const rowNames = computed(() => [...new Set((props.rows ?? props.data.map(cell => cell.y)).map(String))])
/** Every place in the grid, row by row. null is missing. */
const grid = computed(() => {
  const columnAt = new Map(columnNames.value.map((name, i) => [name, i]))
  const rowAt = new Map(rowNames.value.map((name, i) => [name, i]))
  const values = new Array<number | null>(columnAt.size * rowAt.size).fill(null)
  for (const { x, y, value } of props.data) {
    const column = columnAt.get(String(x))
    const row = rowAt.get(String(y))
    if (column !== undefined && row !== undefined) values[row * columnAt.size + column] = known(value) ? value : null
  }
  return values
})

const split = computed(() => known(props.middle) ? props.middle : null)
const scale = computed(() => {
  let [low, high] = [Infinity, -Infinity]
  for (const value of [...grid.value, split.value]) {
    if (value === null) continue
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  const nice = niceScale(known(props.min) ? props.min : low, known(props.max) ? props.max : high, 10)
  low = known(props.min) ? props.min : nice.min
  high = known(props.max) ? props.max : nice.max
  return low < high ? { low, high } : low > high ? { low: high, high: low } : { low, high: low + 1 }
})

/** How strong the colour is (0 to 100), and on which side of the middle. */
function shade(value: number): { strength: number, below: boolean } {
  const { low, high } = scale.value
  const from = split.value
  // Both sides use the same steps, so equally far from the middle is equally strong.
  const part = from === null
    ? (value - low) / (high - low)
    : Math.abs(value - from) / Math.max(Math.abs(high - from), Math.abs(low - from))
  return { strength: Math.round(clamp(part, 0, 1) * 1000) / 10, below: from !== null && value < from }
}
function colorOf(value: number): string {
  const { strength, below } = shade(value)
  return `color-mix(in oklab, var(${below ? '--below' : '--high'}) ${strength}%, var(--low))`
}

const shorten = (name: string, space: number) => {
  const letters = Math.max(3, Math.floor(space / 7.2))
  return name.length > letters ? `${name.slice(0, letters - 1).trimEnd()}…` : name
}
const rowLabels = computed(() => rowNames.value.map(name => shorten(name, width.value * 0.28)))
const box = computed(() => ({ left: labelWidth(rowLabels.value) + 16, right: width.value - 2, top: 2, bottom: Math.max(3, props.height - 28) }))
const pitch = computed(() => ({
  x: Math.max(0, box.value.right - box.value.left) / Math.max(1, columnNames.value.length),
  y: (box.value.bottom - box.value.top) / Math.max(1, rowNames.value.length),
}))

const cells = computed(() => {
  const { left, right, top, bottom } = box.value
  const count = columnNames.value.length
  // Two pixels between cells, less when they are tiny.
  const gapX = Math.min(2, pitch.value.x * 0.35)
  const gapY = Math.min(2, pitch.value.y * 0.35)
  const w = pitch.value.x - gapX
  const h = pitch.value.y - gapY
  const dot = Math.min(w, h, clamp(Math.min(w, h) * 0.2, 3, 5))
  return grid.value.map((value, i) => {
    const x = left + (i % count) * pitch.value.x + gapX / 2
    const y = top + Math.floor(i / count) * pitch.value.y + gapY / 2
    // The wave starts in the bottom left corner and spreads in a circle.
    const wait = Math.hypot(x - left, bottom - y - h) / Math.max(1, Math.hypot(right - left, bottom - top))
    const place = value === null
      ? { x: round(x + (w - dot) / 2), y: round(y + (h - dot) / 2), width: round(dot), height: round(dot), rx: round(dot / 2) }
      : { x: round(x), y: round(y), width: round(w), height: round(h), rx: round(clamp(props.radius, 0, Math.min(w, h) / 2)) }
    const { strength, below } = value === null ? { strength: 0, below: false } : shade(value)
    return {
      place, below, missing: value === null, text: value === null ? '' : show(value),
      ring: { x: round(x - 1), y: round(y - 1), width: round(w + 2), height: round(h + 2), rx: round(clamp(props.radius + 1, 0, Math.min(w, h) / 2 + 1)) },
      center: { x: round(x + w / 2), y: round(y + h / 2) },
      style: { '--strength': `${strength}%`, '--wait': round(wait) },
    }
  })
})
/** Only when the longest number fits: some with and some without looks like missing data. */
const showNumbers = computed(() => props.values && pitch.value.y >= 20 && pitch.value.x >= labelWidth(cells.value.map(cell => cell.text)) + 6)

const columnTicks = computed(() => {
  const names = columnNames.value.map(name => shorten(name, width.value * 0.28))
  const ticks: Array<{ at: number, label: string }> = []
  let free = 0
  for (const i of pickLabels(names.length, box.value.right - box.value.left, labelWidth(names) + 10)) {
    const half = labelWidth([names[i]!]) / 2
    const at = clamp(box.value.left + (i + 0.5) * pitch.value.x, half, Math.max(half, width.value - half))
    if (at - half < free) continue
    ticks.push({ at, label: names[i]! })
    free = at + half + 6
  }
  return ticks
})
const rowTicks = computed(() => pickLabels(rowNames.value.length, box.value.bottom - box.value.top, 15)
  .map(i => ({ at: box.value.top + (i + 0.5) * pitch.value.y, label: rowLabels.value[i]! })))

const show = (value: number) => (props.format ?? formatNumber)(value)
const activeCell = computed(() => active.value === null ? undefined : cells.value[active.value])
const activeValue = computed(() => active.value === null ? null : grid.value[active.value] ?? null)

function locate(x: number, y: number): number | null {
  const { left, right, top, bottom } = box.value
  if (cells.value.length === 0 || x < left - 8 || x > right + 8 || y < top - 8 || y > bottom + 8) return null
  const column = clamp(Math.floor((x - left) / pitch.value.x), 0, columnNames.value.length - 1)
  const row = clamp(Math.floor((y - top) / pitch.value.y), 0, rowNames.value.length - 1)
  return row * columnNames.value.length + column
}

const tip = computed(() => {
  const i = active.value
  const cell = activeCell.value
  if (i === null || !cell) return null
  const { ring, center } = cell
  const half = width.value / 2
  const value = activeValue.value
  return {
    // Next to the cell and not on top of it. The frame turns the tooltip around at half the width.
    x: center.x > half ? Math.max(ring.x, half + 0.1) : Math.min(ring.x + ring.width, half),
    y: center.y,
    title: `${rowNames.value[Math.floor(i / columnNames.value.length)]}, ${columnNames.value[i % columnNames.value.length]}`,
    rows: [value === null ? { value: props.missing } : { value: show(value), color: colorOf(value) }],
  }
})

// The frame walks through the parts one by one. Here we work out where an arrow
// key should go in a grid, before the frame hears the key, and swap it in after.
let aim: number | null = null
function aimKey(event: KeyboardEvent): void {
  aim = null
  const now = active.value
  if (now === null || event.ctrlKey || event.metaKey || event.altKey) return
  const count = columnNames.value.length
  const column = now % count
  if (event.key === 'ArrowRight') aim = column < count - 1 ? now + 1 : now
  else if (event.key === 'ArrowLeft') aim = column > 0 ? now - 1 : now
  else if (event.key === 'ArrowDown') aim = now + count < cells.value.length ? now + count : now
  else if (event.key === 'ArrowUp') aim = now >= count ? now - count : now
}
function onActive(next: number | null): void {
  active.value = aim ?? next
  aim = null
}

const table = computed(() => {
  const count = columnNames.value.length
  return {
    columns: ['', ...columnNames.value],
    rows: rowNames.value.map((name, r) => [name, ...grid.value.slice(r * count, (r + 1) * count).map(value => value === null ? props.missing : show(value))]),
  }
})

const isEmpty = computed(() => grid.value.every(value => value === null))
const key = computed(() => {
  const { low, high } = scale.value
  const text = props.format ?? formatCompact
  const from = split.value !== null && split.value > low && split.value < high ? split.value : null
  const partOf = (value: number) => round(clamp((value - low) / (high - low), 0, 1) * 100)
  const stops = [low, ...(from === null ? [] : [from]), high].map(value => `${colorOf(value)} ${partOf(value)}%`)
  const [first, last] = [text(low), text(high)]
  const size = Math.max(168, labelWidth([first]) + labelWidth([last]) + 16)
  let center: { at: number, label: string } | null = null
  if (from !== null) {
    const [at, half] = [partOf(from), labelWidth([text(from)]) / 2 + 6]
    if (at / 100 * size - half > labelWidth([first]) && at / 100 * size + half < size - labelWidth([last])) center = { at, label: text(from) }
  }
  return {
    first, last, center, size, background: `linear-gradient(in oklab to right, ${stops.join(', ')})`,
    pointer: activeValue.value === null ? null : partOf(activeValue.value),
  }
})
</script>

<template>
  <div class="remco-heatmap-chart" :class="{ 'is-split': split !== null }" @keydown.capture="aimKey" @keydown="aim = null">
    <div v-if="legend && !isEmpty" class="key" aria-hidden="true">
      <div class="scale" :style="{ width: `${key.size}px` }">
        <div class="bar" :style="{ background: key.background }">
          <span class="pointer" :class="{ 'is-shown': key.pointer !== null }" :style="{ left: `${key.pointer ?? 50}%` }" />
        </div>
        <div class="numbers">
          <span>{{ key.first }}</span>
          <span v-if="key.center" class="center" :style="{ left: `${key.center.at}%` }">{{ key.center.label }}</span>
          <span>{{ key.last }}</span>
        </div>
      </div>
      <span v-if="grid.includes(null)" class="none"><span>{{ missing }}</span></span>
    </div>
    <ChartFrame
      v-model:width="width" :active :label :height :table :tip :locate :count="cells.length" :duration :start :loading placeholder="bars"
      @update:active="onActive" @update:progress="onProgress"
    >
      <ChartAxes v-bind="box" :x="columnTicks" :y="rowTicks" grid="none" />
      <g :class="`is-${stage}`" :style="{ '--duration': `${duration}s` }">
        <rect
          v-for="(cell, i) in cells" :key="i" v-memo="[cell]" class="cell"
          :class="{ 'is-below': cell.below, 'is-missing': cell.missing }" v-bind="cell.place" :style="cell.style"
        />
        <template v-if="showNumbers">
          <text
            v-for="(cell, i) in cells" :key="i" v-memo="[cell]" class="number" :class="{ 'is-below': cell.below }"
            :x="cell.center.x" :y="cell.center.y" dy="0.35em" text-anchor="middle" :style="cell.style"
          >{{ cell.text }}</text>
        </template>
      </g>
      <rect v-if="activeCell" class="ring" v-bind="activeCell.ring" />
      <text v-if="isEmpty" class="nothing" :x="width / 2" :y="height / 2" text-anchor="middle">{{ missing }}</text>
    </ChartFrame>
  </div>
</template>

<style scoped>
.remco-heatmap-chart {
  --surface: var(--remco-chart-surface, Canvas);
  --high: var(--remco-heatmap-chart-high, var(--remco-chart-1, #338ced));
  --below: var(--remco-heatmap-chart-below, var(--remco-chart-2, #e76624));
  --low: var(--remco-heatmap-chart-low, color-mix(in oklab, var(--high) 20%, var(--surface)));
  --dot: var(--remco-heatmap-chart-missing, color-mix(in srgb, currentcolor 40%, transparent));

  min-width: 0;
  color: var(--remco-chart-ink, currentcolor);
}

.is-split {
  --low: var(--remco-heatmap-chart-middle, color-mix(in oklab, #808080 36%, var(--surface)));
}

.cell,
.number {
  --hue: var(--high);
  --fill: color-mix(in oklab, var(--hue) var(--strength), var(--low));
}

.is-below {
  --hue: var(--below);
}

/* `color` moves here and not `fill`: Chrome 159 crashes on @keyframes with a `fill` that mixes in currentcolor. */
.cell {
  color: var(--fill);
  fill: currentcolor;
  transform-box: fill-box;
  transform-origin: center;
  transition: color 0.7s cubic-bezier(0.22, 1, 0.36, 1);
}

.cell.is-missing {
  color: var(--dot);
}

/* Every cell starts as a small dot and opens when the wave reaches it. Missing cells stay a dot. */
.is-waiting > *,
.is-entering > * {
  animation: open calc(var(--duration) * 0.42) cubic-bezier(0.22, 1, 0.36, 1) calc(var(--duration) * 0.54 * var(--wait)) both;
}

.is-waiting > .number,
.is-entering > .number {
  animation-name: appear;
}

.is-waiting > .is-missing,
.is-entering > .is-missing {
  animation: none;
}

.is-waiting > * {
  animation-play-state: paused;
}

@keyframes open {
  from {
    opacity: 0.5;
    transform: scale(0.16);
  }
}

@keyframes appear {
  from {
    opacity: 0;
  }
}

.number {
  fill: #fff;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

/* Near-black on light cells, white on dark ones. */
@supports (color: oklch(from red l c h)) {
  .number {
    fill: oklch(from var(--fill) clamp(0.16, (0.6 - l) * 1000, 1) 0 0);
  }
}

.ring {
  fill: none;
  stroke: currentcolor;
  stroke-width: 2;
  pointer-events: none;
  transition: x 0.25s cubic-bezier(0.2, 0.8, 0.2, 1), y 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.nothing {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 13px;
}

.key {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  align-items: flex-start;
  margin-bottom: 16px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
}

.numbers,
.none span {
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
}

.scale {
  max-width: 100%;
}

.bar {
  position: relative;
  height: 8px;
  border-radius: 3px;
}

.pointer {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 2px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--remco-chart-ink, CanvasText);
  box-shadow: 0 0 0 2px var(--surface);
  opacity: 0;
  transition: left 0.2s ease-out, opacity 0.14s ease-out;
}

.pointer.is-shown {
  opacity: 1;
}

.numbers {
  position: relative;
  display: flex;
  gap: 12px;
  justify-content: space-between;
  margin-top: 5px;
}

.center {
  position: absolute;
  transform: translateX(-50%);
}

.none {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: -4px;
}

.none::before {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--dot);
  content: '';
}

@media (prefers-reduced-motion: reduce) {
  .cell,
  .ring,
  .pointer {
    transition: none;
  }
}
</style>
