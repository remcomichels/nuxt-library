<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartBrush from '../_shared/ChartBrush.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import ChartHover from '../_shared/ChartHover.vue'
import { enter, formatCompact, formatNumber, labelWidth, linear, niceScale } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { trendOf } from '../_shared/chartExtras'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { useSmooth } from '../_shared/useSmooth'
import CandleCross from './CandleCross.vue'
import { decimalsOf, joinCandles, priceLabels, rectPath, replay, toCandle } from './candles'

const props = withDefaults(defineProps<{
  /** One object per period, such as { date: '3 Mar', open: 12, high: 15, low: 11, close: 14, volume: 300 }. */
  data: Array<Record<string, string | number | null>>
  /** The key with the text for below the chart. */
  x: string
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  volume?: boolean
  lastPrice?: boolean
  hollow?: 'rising' | 'falling'
  merge?: boolean
  /** What shows where you point: a light column, or a big cross with the values on the axes. */
  cursor?: 'column' | 'cross'
  /** With the cross: seconds to press before all values of a candle show. */
  hold?: number
  /** A straight dashed line that shows where the price is going. */
  trend?: boolean
  notes?: ChartNote[]
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  /** Compare two candles by dragging over the chart. Not with the cross, which is dragged itself. */
  select?: boolean
  /** A strip below the chart to zoom in with. */
  brush?: boolean
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  height: 320, volume: true, lastPrice: true, hollow: 'rising', merge: true, cursor: 'column', hold: 0.5,
  trend: false, notes: () => [], bands: () => [], background: 'none', grid: true, gridLines: 'solid', select: false, brush: false, loading: false,
  legend: true, duration: 1.8, start: 85, format: undefined,
})

const RISING = 'var(--remco-candlestick-chart-rising, var(--remco-chart-1, #338ced))'
const FALLING = 'var(--remco-candlestick-chart-falling, var(--remco-chart-2, #e76624))'
const MINIMUM_SPACE = 5 // a hollow body of 3px and 2px of air
const OVERLAP = 0.3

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
const rows = computed(() => shown.value.map(toCandle))
const known = computed(() => rows.value.filter(row => Number.isFinite(row.open)))
const scale = computed(() => {
  let min = Infinity
  let max = -Infinity
  for (const { low, high } of known.value) {
    min = Math.min(min, low)
    max = Math.max(max, high)
  }
  if (min > max) return { min: 0, max: 1, step: 1, ticks: [] }
  // Prices don't start at zero: only a little room around them, so the candles are as tall as possible.
  const room = min === max ? Math.abs(min) * 0.01 || 1 : (max - min) * 0.04
  min -= room
  max += room
  const { ticks } = niceScale(min, max, props.height < 240 ? 3 : 5)
  return { min, max, step: ticks[1]! - ticks[0]!, ticks: ticks.filter(tick => tick >= min && tick <= max) }
})
const labels = computed(() => priceLabels(scale.value.ticks))
const digits = computed(() => decimalsOf(known.value.flatMap(row => [row.open, row.high, row.low, row.close]), scale.value.step))
const priceFormat = computed(() => new Intl.NumberFormat('en-US', { minimumFractionDigits: digits.value, maximumFractionDigits: digits.value }))
const show = (price: number) => Number.isFinite(price) ? (props.format ?? priceFormat.value.format)(price) : '–'
const last = computed(() => known.value.at(-1)?.close)

const hasVolume = computed(() => props.volume && rows.value.some(row => Number.isFinite(row.volume)))
const tagWidth = computed(() => props.lastPrice && last.value !== undefined ? labelWidth([show(last.value)]) + 12 : 0)
const box = computed(() => {
  const crossWidth = props.cursor === 'cross' ? labelWidth([show(scale.value.min), show(scale.value.max)]) + 12 : 0
  const gutter = Math.max(labelWidth(labels.value) + 6, tagWidth.value, crossWidth, hasVolume.value ? 44 : 0) + 6
  const [top, bottom] = [10, props.height - 34]
  const strip = hasVolume.value ? Math.round((bottom - top) * 0.18) : 0
  return { left: 0, right: Math.max(20, width.value - gutter), top, bottom, price: bottom - (strip ? strip + 30 : 0), strip: bottom - strip }
})

const candles = computed(() => {
  const room = box.value.right / Math.max(1, rows.value.length)
  return joinCandles(rows.value, props.merge ? Math.ceil(MINIMUM_SPACE / room) : 1)
})
const mostVolume = computed(() => candles.value.reduce((most, { volume }) => volume > most ? volume : most, 0))
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, mostVolume.value || 1,
  ...candles.value.flatMap(({ open, high, low, close, volume }) => [open, high, low, close, volume]),
], () => zooming.value ? 0 : 0.7)
const moving = computed(() => candles.value.map((_, i) => {
  const [open = Number.NaN, high = Number.NaN, low = Number.NaN, close = Number.NaN, volume = Number.NaN] = smooth.value.slice(3 + i * 5, 8 + i * 5)
  return { open, high, low, close, volume }
}))

const slot = computed(() => box.value.right / Math.max(1, candles.value.length))
const toX = (i: number) => (i + 0.5) * slot.value
const toY = computed(() => {
  const y = linear([smooth.value[0]!, smooth.value[1]!], [box.value.price, box.value.top])
  return (price: number) => Math.min(box.value.price, Math.max(box.value.top, y(price)))
})
// Whole pixels, and a wick that is exactly in the middle: that keeps 200 candles sharp.
const size = computed(() => {
  const body = Math.floor(Math.min(20, Math.max(slot.value * 0.68, Math.min(3, slot.value - 1), 1)))
  const wick = body >= 12 ? 2 : 1
  return { body: body - (body - wick) % 2, wick }
})

const shapes = computed(() => {
  const { body, wick } = size.value
  const { strip, bottom } = box.value
  const paths = { rising: '', falling: '', volume: '' }
  moving.value.forEach((candle, i) => {
    const t = enter(progress.value, i, moving.value.length, OVERLAP)
    if (t <= 0) return
    const x = Math.round(toX(i) - body / 2)
    if (candle.volume > 0 && hasVolume.value) {
      const height = Math.max(1, Math.round((bottom - strip) * Math.min(1, candle.volume / smooth.value[2]!) * t))
      paths.volume += rectPath(x, bottom - height, body, height, Math.min(4, Math.floor(body / 3)))
    }
    if (!Number.isFinite(candle.open)) return
    const way = candle.close >= candle.open ? 'rising' : 'falling'
    const now = replay(candle, t)
    const [high, low] = [now.high, now.low].map(price => Math.round(toY.value(price))) as [number, number]
    const top = Math.round(toY.value(Math.max(now.open, now.close)))
    const height = Math.max(wick, Math.round(toY.value(Math.min(now.open, now.close))) - top)
    const middle = x + (body - wick) / 2
    if (high < top) paths[way] += rectPath(middle, high, wick, top - high)
    if (low > top + height) paths[way] += rectPath(middle, top + height, wick, low - top - height)
    const round = body >= 9 ? 2 : 0
    paths[way] += rectPath(x, top, body, height, round, round)
    // The hole of a hollow candle: fill-rule evenodd leaves it empty.
    if (way === props.hollow && height > 2 * wick && body > 2 * wick) paths[way] += rectPath(x + wick, top + wick, body - 2 * wick, height - 2 * wick)
  })
  return paths
})

// During the entrance the price tag follows the market, from the first close to the last.
const tag = computed(() => {
  const closes = moving.value.map(candle => candle.close).filter(Number.isFinite)
  if (!props.lastPrice || closes.length === 0) return null
  const done = progress.value >= 1 ? 1 : Math.min(1, Math.max(0, (progress.value - 0.25 * OVERLAP) / (1 - OVERLAP)))
  const at = done * (closes.length - 1)
  const before = closes[Math.floor(at)]!
  const price = before + (closes[Math.ceil(at)]! - before) * (at % 1)
  return { y: Math.round(toY.value(price)), text: show(Number(price.toFixed(digits.value))), opacity: Math.min(1, progress.value * 8) }
})

const yTicks = computed(() => {
  const y = linear([smooth.value[0]!, smooth.value[1]!], [box.value.price, box.value.top])
  return scale.value.ticks.map((value, i) => ({ at: y(value), label: labels.value[i]! })).filter(({ at }) => at > box.value.top - 1 && at < box.value.price + 1)
})
const xTicks = computed(() => {
  const longest = Math.max(4, Math.floor(Math.min(140, width.value * 0.4) / 7.2))
  const short = candles.value.map(({ from }) => {
    const name = names.value[from]!
    return name.length > longest ? `${name.slice(0, longest - 1).trimEnd()}…` : name
  })
  const space = labelWidth(short)
  const step = Math.max(1, Math.ceil((space + 20) / slot.value))
  // Not under the first candle if the text would stick out on the left.
  const first = Math.max(0, Math.ceil(space / 2 / slot.value - 0.5))
  return short.map((label, i) => ({ at: toX(i), label })).filter(({ at }, i) => i >= first && (i - first) % step === 0 && at + space / 2 <= width.value)
})

const nameOf = ({ from, to }: { from: number, to: number }) => from === to ? names.value[from]! : `${names.value[from]} – ${names.value[to]}`
function locate(x: number, y: number): number | null {
  mouseY.value = y
  return candles.value.length > 0 ? Math.min(candles.value.length - 1, Math.max(0, Math.floor(x / slot.value))) : null
}
function changeOf(open: number, close: number): string {
  const change = close - open
  const sign = change > 0 ? '+' : change < 0 ? '−' : ''
  return sign + (open === 0 ? show(Math.abs(change)) : `${formatNumber(Math.abs(change / open) * 100)}%`)
}
/** All candles from the first to the last that someone compares, as one. */
function compared([a, b]: [number, number]) {
  const some = candles.value.slice(Math.min(a, b), Math.max(a, b) + 1)
  const priced = some.filter(candle => Number.isFinite(candle.open))
  const [first, end] = [priced[0], priced.at(-1)]
  if (!first || !end) return null
  return {
    title: `${names.value[some[0]!.from]} – ${names.value[some.at(-1)!.to]}`, open: first.open, close: end.close,
    high: priced.reduce((most, { high }) => Math.max(most, high), -Infinity), low: priced.reduce((least, { low }) => Math.min(least, low), Infinity),
  }
}
const tip = computed(() => {
  const all = range.value && compared(range.value)
  if (range.value && all) {
    return {
      x: toX(range.value[1]), y: toY.value(all.close), title: all.title,
      rows: [
        { value: changeOf(all.open, all.close), label: all.close > all.open ? 'Rising' : all.close < all.open ? 'Falling' : 'Unchanged', color: all.close >= all.open ? RISING : FALLING },
        { value: show(all.open), label: 'Open' }, { value: show(all.high), label: 'High' }, { value: show(all.low), label: 'Low' }, { value: show(all.close), label: 'Close' },
      ],
    }
  }
  const candle = active.value === null ? undefined : candles.value[active.value]
  if (active.value === null || !candle) return null
  const { open, high, low, close, volume } = candle
  const hasPrice = Number.isFinite(open)
  return {
    x: toX(active.value), y: hasPrice ? toY.value(close) : box.value.top, title: nameOf(candle),
    rows: [
      ...hasPrice
        ? [
            { value: changeOf(open, close), label: close > open ? 'Rising' : close < open ? 'Falling' : 'Unchanged', color: close >= open ? RISING : FALLING },
            { value: show(open), label: 'Open' }, { value: show(high), label: 'High' },
            { value: show(low), label: 'Low' }, { value: show(close), label: 'Close' },
          ]
        : [{ value: '–', label: 'No price' }],
      ...hasVolume.value ? [{ value: Number.isFinite(volume) ? formatNumber(volume) : '–', label: 'Volume' }] : [],
    ],
  }
})
// --- The cross -----------------------------------------------------------------
/** The height of the mouse or finger. null with the keyboard: then the cross is at the close. */
const mouseY = ref<number | null>(null)
const pressing = ref<'no' | 'waiting' | 'held'>('no')
let holdTimer: ReturnType<typeof setTimeout> | undefined

const crossY = computed(() => Math.min(box.value.bottom, Math.max(box.value.top, mouseY.value ?? tip.value?.y ?? 0)))
/** A price in the upper part, a volume in the strip, and nothing in between. */
function valueAt(y: number): string {
  const { top, price, strip, bottom } = box.value
  const [min, max, most] = smooth.value as [number, number, number]
  if (y <= price) return known.value.length > 0 ? show(Number((max - (y - top) / (price - top) * (max - min)).toFixed(digits.value))) : ''
  return hasVolume.value && y >= strip ? formatCompact(Math.round((bottom - y) / (bottom - strip) * most)) : ''
}

function press(event: PointerEvent): void {
  const plot = (event.target as Element).closest('.plot')
  if (props.cursor !== 'cross' || event.button !== 0 || !plot) return
  release()
  // So you can also drag outside the chart.
  plot.setPointerCapture(event.pointerId)
  pressing.value = 'waiting'
  holdTimer = setTimeout(() => { pressing.value = 'held' }, props.hold * 1000)
}
function release(): void {
  clearTimeout(holdTimer)
  pressing.value = 'no'
}
/** A finger that holds must not scroll the page or open the menu of the browser. */
function keep(event: Event): void {
  if (event.type === 'contextmenu' ? pressing.value !== 'no' : pressing.value === 'held') event.preventDefault()
}
function onKey(event: KeyboardEvent): void {
  if (/^(Arrow|Home|End)/.test(event.key)) mouseY.value = null
}
onBeforeUnmount(release)

// --- What goes behind and in front of the candles ------------------------------
const plot = computed(() => ({ left: box.value.left, right: box.value.right, top: box.value.top, bottom: box.value.price }))
/** The candle that holds this row: with many rows, a candle can hold several. */
const candleOf = (name: string | number) => {
  const row = names.value.indexOf(String(name))
  return row === -1 ? -1 : candles.value.findIndex(({ from, to }) => row >= from && row <= to)
}
function xOf(name: string | number, side: 'from' | 'to'): number | undefined {
  const i = candleOf(name)
  return i === -1 ? undefined : (i + (side === 'from' ? 0 : 1)) * slot.value
}
const trends = computed(() => {
  const trend = props.trend ? trendOf(candles.value.map(candle => candle.close), 0.5) : null
  if (!trend) return []
  const y = linear([smooth.value[0]!, smooth.value[1]!], [box.value.price, box.value.top])
  return [{ from: y(trend.from), to: y(trend.to), color: 'currentcolor' }]
})
const notePlaces = computed(() => props.notes.flatMap((note) => {
  const i = candleOf(note.at)
  return i === -1 ? [] : [{ x: toX(i), y: toY.value(moving.value[i]!.high), text: note.text }]
}))
const rangePlaces = computed<[number, number] | null>(() => range.value && [Math.min(...range.value) * slot.value, (Math.max(...range.value) + 1) * slot.value])

const table = computed(() => ({
  columns: [props.x, 'Open', 'High', 'Low', 'Close', ...hasVolume.value ? ['Volume'] : []],
  rows: rows.value.map(({ open, high, low, close, volume }, i) => [
    names.value[i]!, show(open), show(high), show(low), show(close), ...hasVolume.value ? [Number.isFinite(volume) ? formatNumber(volume) : '–'] : [],
  ]),
}))

// The legend shows a hollow block as four thin edges.
const swatch = (color: string, isHollow: boolean) => isHollow
  ? ['top / 100% 2px', 'bottom / 100% 2px', 'left / 2px 100%', 'right / 2px 100%'].map(edge => `linear-gradient(${color}, ${color}) ${edge} no-repeat`).join(', ')
  : color
const legendItems = computed(() => props.legend && known.value.length > 0
  ? [{ label: 'Rising', color: swatch(RISING, props.hollow === 'rising') }, { label: 'Falling', color: swatch(FALLING, props.hollow === 'falling') }]
  : [])
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused" v-model:range="range"
    class="remco-candlestick-chart" :class="{ 'has-cross': cursor === 'cross' }" :label :height :table :tip :locate :xs="candles.map((_, i) => toX(i))" :count="candles.length" :duration :start :legend="legendItems" :loading placeholder="bars" :select="select && cursor === 'column'"
    :hide-tip="cursor === 'cross' && mouseY !== null && pressing !== 'held'"
    @pointerdown="press" @pointerup="release" @pointercancel="release" @lostpointercapture="release" @touchmove="keep" @contextmenu="keep" @keydown="onKey"
  >
    <ChartBehind v-bind="plot" :background :bands :to-y="toY" :x-of="xOf" />
    <ChartHover v-if="cursor === 'column'" :top="box.top" :bottom="box.bottom" :width :lines="[]" :band="Math.max(slot, 6)" />
    <ChartAxes
      :left="box.left" :right="box.right" :top="box.top" :bottom="box.bottom" :x="xTicks" :y="yTicks.map(({ at }) => ({ at, label: '' }))"
      :lines="gridLines" :grid="grid ? 'y' : 'none'" :baseline="hasVolume ? box.bottom : undefined" :tip="cursor === 'cross' ? tip : null" :width
    />
    <template v-for="tick in yTicks" :key="tick.label">
      <text v-if="!tag || Math.abs(tick.at - tag.y) > 16" class="text" :class="{ 'is-covered': cursor === 'cross' && tip && Math.abs(tick.at - crossY) < 18 }" :x="box.right + 12" :y="tick.at" dy="0.35em">{{ tick.label }}</text>
    </template>
    <template v-if="hasVolume">
      <text class="text" x="0" :y="box.strip - 8">Volume</text>
      <text v-if="mostVolume > 0" class="text" :x="box.right + 12" :y="box.strip" dy="0.35em">{{ formatCompact(mostVolume) }}</text>
      <path class="volume" :d="shapes.volume" />
    </template>
    <path class="candles rising" :class="{ 'is-dimmed': focused === 1 }" :d="shapes.rising" fill-rule="evenodd" />
    <path class="candles falling" :class="{ 'is-dimmed': focused === 0 }" :d="shapes.falling" fill-rule="evenodd" />
    <g v-if="tag" class="last" :opacity="tag.opacity">
      <line x1="0" :x2="box.right + 6" :y1="tag.y" :y2="tag.y" />
      <rect :x="box.right + 6" :y="tag.y - 10" :width="tagWidth" height="20" rx="4" />
      <text :x="box.right + 12" :y="tag.y" dy="0.35em">{{ tag.text }}</text>
    </g>
    <ChartFront v-bind="plot" :trends :notes="notePlaces" :range="rangePlaces" :ready="progress === 1" />
    <template v-if="cursor === 'cross'">
      <CandleCross :y="crossY" :top="box.top" :bottom="box.bottom" :right="box.right" :value-at="valueAt" :waiting="pressing === 'waiting' ? hold : null" />
      <ChartHover :top="box.top" :bottom="box.bottom" :width :lines="[]" :cross="false" :label="tip?.title" />
    </template>
    <template v-if="brush && data.length > 2" #below>
      <ChartBrush
        v-model:range="zoom" v-model:dragging="zooming" :left="box.left" :right="width - box.right" :names="data.map(row => String(row[x] ?? ''))"
        :lines="[{ color: 'currentcolor', values: data.map(row => typeof row.close === 'number' ? row.close : Number.NaN) }]"
      />
    </template>
  </ChartFrame>
</template>

<style scoped>
.has-cross :deep(.plot) {
  cursor: crosshair;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.candles {
  transition: opacity 0.35s ease;
}

.rising {
  fill: var(--remco-candlestick-chart-rising, var(--remco-chart-1, #338ced));
}

.falling {
  fill: var(--remco-candlestick-chart-falling, var(--remco-chart-2, #e76624));
}

.is-dimmed {
  opacity: 0.2;
}

.volume {
  fill: var(--remco-candlestick-chart-volume, color-mix(in srgb, currentcolor 45%, transparent));
}

.text,
.last text {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.text {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  transition: opacity 0.16s ease;
}

/* Makes room for the price of the cross. */
.is-covered {
  opacity: 0;
}

.last line {
  stroke: currentcolor;
  stroke-dasharray: 2 4;
  opacity: 0.7;
  shape-rendering: crispedges;
}

.last rect {
  fill: currentcolor;
}

.last text {
  fill: var(--remco-chart-surface, Canvas);
  font-weight: 600;
}
</style>
