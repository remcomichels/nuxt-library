<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import { formatNumber, linePath, nearest } from '../_shared/chart'
import type { ChartPoint } from '../_shared/chart'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { useSmooth } from '../_shared/useSmooth'
import { whenReached } from '../_shared/whenReached'
import SparklineTip from './SparklineTip.vue'

// Small and light, so dozens fit on one page: a few paths however long the data
// is, an entrance in CSS, and only elements that may also stand inside a sentence.
const props = withDefaults(defineProps<{
  /** The values in order. null leaves a gap. */
  data: Array<number | null>
  /** What it shows, for screen readers. */
  label: string
  /** The name of every value, for the tooltip. */
  names?: string[]
  shape?: 'line' | 'area' | 'bar' | 'step' | 'dots' | 'winloss'
  /** In pixels. 0 fills its place. */
  width?: number
  height?: number
  /** The thickness of the line in pixels. Dots grow along. */
  thickness?: number
  curve?: 'natural' | 'smooth' | 'straight'
  fill?: 'fade' | 'flat' | 'solid'
  /** A dot at the last value, with a soft pulse. */
  endDot?: boolean
  marks?: 'none' | 'ends' | 'extremes'
  /** A quiet line at this value, with another colour below it. Bars stand on it. */
  base?: number
  /** How many of the last values are an expectation. */
  forecast?: number
  /** Shows the value while pointing, and with the arrow keys. */
  interactive?: boolean
  /** Sparklines with the same name show the same place at once. */
  sync?: string
  loading?: boolean
  /** Seconds the entrance takes. 0 skips it. */
  duration?: number
  /** Plays when the top edge is this far down the screen, in % of its height. */
  start?: number
  format?: (value: number) => string
  /** The words for screen readers, in the language of your page. */
  words?: { first?: string, last?: string, lowest?: string, highest?: string, expected?: string, empty?: string }
}>(), {
  names: () => [], shape: 'line', width: 100, height: 28, thickness: 1.5, curve: 'smooth', fill: 'fade', endDot: true, marks: 'none',
  base: undefined, forecast: 0, interactive: false, sync: '', loading: false, duration: 1, start: 90, format: undefined, words: () => ({}),
})

const ABOVE = 'var(--remco-chart-1, #338ced)'
const BELOW = 'var(--remco-chart-2, #e76624)'
/** What a loading sparkline draws. */
const WAITING = [0.4, 0.55, 0.35, 0.6, 0.5, 0.75, 0.6, 0.85, 0.7, 0.95]

const id = useId()
const root = useTemplateRef<HTMLElement>('root')
const plot = useTemplateRef<HTMLElement>('plot')
const { reduced } = useReducedMotion()

const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
const place = (value: number) => Math.round(value * 100) / 100

const columns = computed(() => props.shape === 'bar' || props.shape === 'winloss')
/** NaN where there is no value. */
const amounts = computed(() => props.loading ? WAITING : props.data.map(value => typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN))
const count = computed(() => amounts.value.length)
/** The index of the first expected value. At least one value is known. */
const known = computed(() => props.loading ? count.value : Math.max(1, count.value - Math.max(0, Math.round(props.forecast))))
const ownBase = computed(() => props.base !== undefined && Number.isFinite(props.base) && !props.loading ? props.base : undefined)
/** What bars stand on, and where the colour changes. */
const ground = computed(() => ownBase.value ?? (columns.value && !props.loading ? 0 : undefined))

// Heights from 0 (bottom) to 1 (top), so a change of data can glide without knowing about the scale.
const heights = computed(() => {
  const win = props.shape === 'winloss' && !props.loading
  const base = win ? 0 : props.loading ? 0 : ground.value
  const values = win ? amounts.value.map(value => Math.sign(value - ground.value!)) : amounts.value
  const all = [...values, base ?? Number.NaN, ...(win ? [-1, 1] : [])].filter(Number.isFinite)
  const min = all.reduce((a, b) => Math.min(a, b), Infinity)
  const max = all.reduce((a, b) => Math.max(a, b), -Infinity)
  // Halves, because the distance between two huge numbers can be too large for a number.
  const part = (value: number) => max > min ? (value / 2 - min / 2) / (max / 2 - min / 2) : columns.value ? 0 : 0.5
  return [base === undefined ? 0 : part(base), ...values.map(part)]
})
const smooth = useSmooth(() => heights.value)

/** The real width. When it has to fill its place, the server stretches the drawing. */
const measured = ref(120)
const wide = computed(() => props.width > 0 ? props.width : measured.value)
const endRadius = computed(() => Math.max(2.5, props.thickness * 1.6))
const dotSize = computed(() => Math.max(1, Math.min(props.thickness * 2.4, wide.value / Math.max(1, count.value) * 0.8)))
/** Room at the edges, so nothing sticks out of its box. */
const edge = computed(() => {
  if (columns.value) return 0
  const dots = props.endDot || props.marks !== 'none' ? endRadius.value + 1 : 0
  return Math.min(props.height / 3, Math.max(dots, (props.shape === 'dots' ? dotSize.value : props.thickness) / 2))
})
const step = computed(() => wide.value / Math.max(1, count.value))
const xs = computed(() => amounts.value.map((_, i) => {
  if (columns.value) return (i + 0.5) * step.value
  return count.value > 1 ? edge.value + i * (wide.value - 2 * edge.value) / (count.value - 1) : wide.value / 2
}))
const toY = (part: number) => props.height - edge.value - part * (props.height - 2 * edge.value)
const points = computed<ChartPoint[]>(() => xs.value.map((x, i) => ({ x, y: toY(smooth.value[i + 1] ?? Number.NaN) })))
const baseY = computed(() => toY(smooth.value[0]!))

const colorOf = (i: number) => ground.value !== undefined && amounts.value[i]! < ground.value ? BELOW : ABOVE
const paint = computed(() => props.loading ? 'currentcolor' : ground.value === undefined ? ABOVE : `url(#${id}-sides)`)
const change = computed(() => Math.min(1, Math.max(0, baseY.value / props.height)))
const strength = computed(() => ({ fade: [0.36, 0.02], flat: [0.16, 0.16], solid: [0.6, 0.6] })[props.fill])

const drawnCurve = computed(() => props.shape === 'step' ? 'step' as const : props.curve)
const isLine = computed(() => !columns.value && props.shape !== 'dots')
const line = computed(() => isLine.value ? linePath(points.value, drawnCurve.value) : '')
const area = computed(() => {
  if (props.shape !== 'area' || props.loading) return ''
  const floor = place(ground.value === undefined ? props.height : baseY.value)
  const pieces: ChartPoint[][] = [[]]
  for (const point of points.value) {
    if (Number.isFinite(point.y)) pieces.at(-1)!.push(point)
    else pieces.push([])
  }
  return pieces.filter(piece => piece.length > 1).map(piece => `${linePath(piece, drawnCurve.value)}V${floor}H${place(piece[0]!.x)}Z`).join('')
})
/** All these dots as one path: with round ends, a line without length is a dot. */
const dotsOf = (list: ChartPoint[]) => list.filter(point => Number.isFinite(point.y)).map(point => `M${place(point.x)},${place(point.y)}h0`).join('')

/** Bars as one path. The outer corners are a little round. */
function barsOf(places: number[]): string {
  const gap = step.value >= 4 ? step.value * 0.28 : step.value > 2 ? 0.5 : 0
  const half = Math.min(8, (step.value - gap) / 2)
  return places.map((i) => {
    const point = points.value[i]
    if (!point || !Number.isFinite(point.y)) return ''
    const up = point.y <= baseY.value
    const long = Math.max(1, Math.abs(baseY.value - point.y))
    const corner = Math.min(2, half / 2, long / 2)
    // Something of zero stays visible, on the side where there is room.
    const inside = up && baseY.value >= 1 ? -1 : 1
    const end = place(baseY.value + inside * long)
    const [left, right] = [place(point.x - half), place(point.x + half)]
    const turn = place(end - inside * corner)
    return `M${left},${place(baseY.value)}V${turn}Q${left},${end} ${place(left + corner)},${end}H${place(right - corner)}Q${right},${end} ${right},${turn}V${place(baseY.value)}Z`
  }).join('')
}
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i)
const bars = computed(() => columns.value ? { now: barsOf(range(0, known.value)), later: barsOf(range(known.value, count.value)) } : null)

/** The first, last, lowest and highest of what is known. */
const facts = computed(() => {
  const list = props.loading ? [] : amounts.value.slice(0, known.value).flatMap((value, i) => Number.isFinite(value) ? [i] : [])
  if (list.length === 0) return null
  const pick = (better: (a: number, b: number) => boolean) => list.reduce((best, i) => better(amounts.value[i]!, amounts.value[best]!) ? i : best)
  return { first: list[0]!, last: list.at(-1)!, lowest: pick((a, b) => a < b), highest: pick((a, b) => a > b) }
})
const end = computed(() => props.endDot && !columns.value && facts.value ? facts.value.last : null)
const marked = computed(() => {
  if (!facts.value || props.marks === 'none' || props.shape === 'winloss') return []
  const { first, last, lowest, highest } = facts.value
  if (props.marks === 'extremes') return amounts.value[lowest] === amounts.value[highest] ? [] : [{ i: lowest, hollow: true }, { i: highest, hollow: false }]
  return [...new Set([first, last])].map(i => ({ i, hollow: false }))
})
const dotMarks = computed(() => columns.value ? [] : marked.value.filter(({ i }) => i !== end.value))

const spokenLabel = computed(() => {
  if (props.loading) return props.label
  const words = { first: 'first', last: 'last', lowest: 'lowest', highest: 'highest', expected: 'expected', empty: 'no data', ...props.words }
  if (!facts.value) return `${props.label}: ${words.empty}`
  const tell = (word: string, i: number) => `${word} ${show(amounts.value[i]!)}${props.names[i] ? ` (${props.names[i]})` : ''}`
  const { first, last, lowest, highest } = facts.value
  const parts = [tell(words.first, first), tell(words.last, last), tell(words.lowest, lowest), tell(words.highest, highest)]
  const later = amounts.value.findLastIndex(Number.isFinite)
  if (later >= known.value) parts.push(tell(words.expected, later))
  return `${props.label}: ${parts.join(', ')}`
})

// Entrance: CSS does the moving, this only says when.
const entrance = ref<'waiting' | 'playing' | 'done'>('done')
let stopWaiting: (() => void) | undefined
function play(): void {
  stopWaiting?.()
  entrance.value = 'done'
  if (props.loading || reduced.value || !(props.duration > 0) || !root.value) return
  entrance.value = 'waiting'
  stopWaiting = whenReached(root.value, props.start, () => { entrance.value = 'playing' })
}

// Pointing. With `sync` the place goes to the others as an event on the page, so
// there is no shared state: it also reaches other apps, and never exists on the server.
const active = ref<number | null>(null)
const withKeyboard = ref(false)
/** Whether the visitor points here, and not at another one with the same name. */
let own = false
interface Message { from: HTMLElement | null, at: number | null }
const eventOf = (name: string) => `remco-sparkline:${name}`

function tell(name: string, i: number | null): void {
  if (!name) return
  const at = i === null ? null : count.value > 1 ? i / (count.value - 1) : 0
  document.dispatchEvent(new CustomEvent<Message>(eventOf(name), { detail: { from: root.value, at } }))
}
function hear(event: Event): void {
  const { from, at } = (event as CustomEvent<Message>).detail
  if (from === root.value) return
  own = withKeyboard.value = false
  // As a part of the whole, so a longer or shorter list shows the same moment.
  active.value = at === null || count.value === 0 || props.loading ? null : Math.round(at * (count.value - 1))
}
function activate(i: number | null): void {
  if (i === null) document.removeEventListener('pointerdown', touchOutside)
  if (i === active.value && (own || i === null)) return
  if (i === null && !own) return
  own = i !== null
  active.value = i
  tell(props.sync, i)
}
function point(event: PointerEvent): void {
  const box = plot.value?.getBoundingClientRect()
  if (!props.interactive || props.loading || !box?.width) return
  withKeyboard.value = false
  activate(nearest(xs.value, (event.clientX - box.left) * wide.value / box.width))
  // A finger that lifts keeps the value, until the next touch somewhere else.
  if (event.type === 'pointerdown' && event.pointerType === 'touch') document.addEventListener('pointerdown', touchOutside)
}
function touchOutside(event: PointerEvent): void {
  if (!plot.value?.contains(event.target as Node)) activate(null)
}
function leave(event: PointerEvent): void {
  if (event.pointerType !== 'touch') activate(null)
}
function onKey(event: KeyboardEvent): void {
  if (!props.interactive || props.loading || event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key === 'Escape') return activate(null)
  const now = active.value
  const last = count.value - 1
  const next = { ArrowRight: Math.min(last, (now ?? -1) + 1), ArrowLeft: Math.max(0, (now ?? last + 1) - 1), Home: 0, End: last }[event.key]
  if (next === undefined || last < 0) return
  event.preventDefault()
  activate(next)
  withKeyboard.value = true
}
const spoken = computed(() => withKeyboard.value && active.value !== null ? [props.names[active.value], show(amounts.value[active.value] ?? Number.NaN)].filter(Boolean).join(' ') : '')

// The pulse only exists while it is on the screen.
const onScreen = ref(false)
const pulses = computed(() => end.value !== null && !reduced.value && onScreen.value && entrance.value !== 'waiting')
let screenObserver: IntersectionObserver | undefined
let sizeObserver: ResizeObserver | undefined
let sizeFrame = 0

function measure(): void {
  const size = plot.value?.clientWidth
  if (size) measured.value = size
}
function followSize(): void {
  sizeObserver?.disconnect()
  if (props.width > 0 || !plot.value) return
  measure()
  sizeObserver ??= new ResizeObserver(() => {
    cancelAnimationFrame(sizeFrame)
    sizeFrame = requestAnimationFrame(measure)
  })
  sizeObserver.observe(plot.value)
}
function followScreen(): void {
  screenObserver?.disconnect()
  onScreen.value = false
  if (!props.endDot || !root.value) return
  screenObserver ??= new IntersectionObserver((entries) => { onScreen.value = entries.at(-1)?.isIntersecting ?? false })
  screenObserver.observe(root.value)
}

onMounted(() => {
  followSize()
  followScreen()
  play()
  if (props.sync) document.addEventListener(eventOf(props.sync), hear)
})
onBeforeUnmount(() => {
  activate(null)
  if (props.sync) document.removeEventListener(eventOf(props.sync), hear)
  stopWaiting?.()
  sizeObserver?.disconnect()
  screenObserver?.disconnect()
  cancelAnimationFrame(sizeFrame)
})
watch(() => props.width > 0, followSize, { flush: 'post' })
watch(() => props.endDot, followScreen, { flush: 'post' })
watch(() => [props.duration, props.start, props.loading], play, { flush: 'post' })
watch(reduced, (isReduced) => { if (isReduced) play() })
watch(() => props.sync, (now, before) => {
  if (own) tell(before, null)
  own = false
  active.value = null
  if (before) document.removeEventListener(eventOf(before), hear)
  if (now) document.addEventListener(eventOf(now), hear)
})
// Before anything is drawn: the active value may no longer exist.
watch([count, () => props.loading, () => props.interactive], () => {
  if (own) activate(null)
  else active.value = null
}, { flush: 'sync' })
</script>

<template>
  <span
    ref="root" class="remco-sparkline" :class="[`is-${entrance}`, { 'is-fluid': !(width > 0), 'is-interactive': interactive }]"
    :style="{ width: width > 0 ? `${width}px` : '100%', height: `${height}px`, '--duration': `${duration}s` }"
  >
    <span
      ref="plot" class="plot" role="img" :aria-label="spokenLabel" :aria-busy="loading || undefined" :tabindex="interactive && !loading && count > 0 ? 0 : undefined"
      @pointermove="point" @pointerdown="point" @pointerleave="leave" @pointercancel="activate(null)" @keydown="onKey" @blur="activate(null)"
    >
      <svg :viewBox="`0 0 ${wide} ${height}`" preserveAspectRatio="none" aria-hidden="true" :class="{ 'is-loading': loading }">
        <defs v-if="!loading && (ground !== undefined || area || forecast > 0)">
          <linearGradient v-if="ground !== undefined" :id="`${id}-sides`" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" :y2="height">
            <stop :offset="change" :style="{ stopColor: ABOVE }" />
            <stop :offset="change" :style="{ stopColor: BELOW }" />
          </linearGradient>
          <linearGradient v-if="area" :id="`${id}-fill`" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" :y2="height">
            <stop offset="0" :style="{ stopColor: ABOVE }" :stop-opacity="strength[0]" />
            <stop :offset="ground === undefined ? 1 : change" :style="{ stopColor: ABOVE }" :stop-opacity="strength[1]" />
            <template v-if="ground !== undefined">
              <stop :offset="change" :style="{ stopColor: BELOW }" :stop-opacity="strength[1]" />
              <stop offset="1" :style="{ stopColor: BELOW }" :stop-opacity="strength[0]" />
            </template>
          </linearGradient>
          <template v-if="isLine && known < count">
            <clipPath :id="`${id}-now`"><rect x="-9" y="-99" :width="xs[known - 1]! + 9" :height="height + 198" /></clipPath>
            <clipPath :id="`${id}-later`"><rect :x="xs[known - 1]" y="-99" :width="wide" :height="height + 198" /></clipPath>
          </template>
        </defs>

        <line v-if="ownBase !== undefined && count > 0" class="base" x1="0" :x2="wide" :y1="place(baseY)" :y2="place(baseY)" />
        <path v-if="area" class="mark" :d="area" :fill="`url(#${id}-fill)`" />
        <template v-if="isLine">
          <path v-if="known < count" class="line is-later" :d="line" :stroke="paint" :stroke-width="thickness" :clip-path="`url(#${id}-later)`" />
          <path class="line" :d="line" :stroke="paint" :stroke-width="thickness" :clip-path="known < count ? `url(#${id}-now)` : undefined" />
        </template>
        <template v-else-if="shape === 'dots'">
          <path class="line" :d="dotsOf(points)" :stroke="paint" :stroke-width="dotSize" />
          <!-- Expected dots are open. -->
          <path v-if="known < count" class="line surface is-later" :d="dotsOf(points.slice(known))" :stroke-width="dotSize * 0.55" />
        </template>
        <g v-else-if="bars" class="bars" :style="{ transformOrigin: `0 ${place(baseY)}px` }">
          <path class="mark" :class="{ 'is-quiet': active !== null || marked.length > 0 }" :d="bars.now" :fill="paint" />
          <path v-if="bars.later" class="mark is-later" :d="bars.later" :fill="paint" :stroke="paint" />
          <path v-if="active !== null" class="active" :d="barsOf([active])" :fill="paint" />
          <path v-else-if="marked.length > 0" class="marked" :d="barsOf(marked.map(({ i }) => i))" :fill="paint" />
        </g>

        <g v-for="{ i, hollow } in dotMarks" :key="i" class="point">
          <path class="line surface" :d="dotsOf([points[i]!])" :stroke-width="endRadius * 2 + 2" />
          <path class="line" :d="dotsOf([points[i]!])" :stroke="marks === 'ends' ? colorOf(i) : 'currentcolor'" :stroke-width="endRadius * 2" />
          <path v-if="hollow" class="line surface" :d="dotsOf([points[i]!])" :stroke-width="endRadius * 2 - 2.5" />
        </g>
        <g v-if="end !== null" class="end">
          <path class="line surface" :d="dotsOf([points[end]!])" :stroke-width="endRadius * 2 + 2" />
          <path class="line" :d="dotsOf([points[end]!])" :stroke="colorOf(end)" :stroke-width="endRadius * 2" />
        </g>
      </svg>
      <span
        v-if="pulses && end !== null" class="pulse"
        :style="{ left: `${points[end]!.x / wide * 100}%`, top: `${points[end]!.y}px`, width: `${endRadius * 2}px`, height: `${endRadius * 2}px`, margin: `${-endRadius}px`, background: colorOf(end) }"
      />
    </span>
    <Transition name="fade">
      <SparklineTip
        v-if="active !== null && points[active]" :index="active" :points :curve="shape === 'dots' ? 'straight' : drawnCurve" :width="wide" :height :marker="!columns"
        :radius="endRadius" :color="colorOf(active)" :value="show(amounts[active]!)" :name="names[active]"
      />
    </Transition>
    <span v-if="interactive" class="hidden" aria-live="polite">{{ spoken }}</span>
  </span>
</template>

<style scoped>
.remco-sparkline {
  position: relative;
  display: inline-block;
  vertical-align: middle;
}

.plot {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 2px;
  outline: none;
  -webkit-tap-highlight-color: transparent;
}

.is-interactive .plot {
  touch-action: pan-y;
}

.plot:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 4px;
}

svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.line {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* The server doesn't know the width yet: the drawing may stretch, its lines may not. */
.is-fluid .line,
.is-fluid .base {
  vector-effect: non-scaling-stroke;
}

.line.is-later {
  stroke-dasharray: 2 4;
}

.surface,
.surface.is-later {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-dasharray: none;
}

.base {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  stroke-dasharray: 2 3;
}

.mark {
  transition: opacity 0.25s ease;
}

.mark.is-quiet {
  opacity: 0.4;
}

.mark.is-later {
  fill-opacity: 0.2;
  stroke-width: 1;
}

.is-loading {
  opacity: 0.18;
  animation: breathe 1.6s ease-in-out infinite;
}

.pulse {
  position: absolute;
  border-radius: 50%;
  opacity: 0;
  pointer-events: none;
  animation: pulse 2.8s cubic-bezier(0.2, 0.6, 0.3, 1) infinite;
}

.is-waiting svg {
  visibility: hidden;
}

.is-playing svg {
  animation: draw var(--duration) cubic-bezier(0.5, 0, 0.2, 1);
}

.is-playing .bars {
  animation: grow var(--duration) cubic-bezier(0.3, 0.7, 0.2, 1);
}

.is-playing .end,
.is-playing .point {
  transform-box: fill-box;
  transform-origin: center;
  animation: land 0.5s cubic-bezier(0.2, 1.4, 0.4, 1) calc(var(--duration) * 0.85) backwards;
}

.is-playing .pulse {
  animation-delay: var(--duration);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.16s ease-out;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* Only for screen readers. */
.hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@keyframes draw {
  from { clip-path: inset(-12px 100% -12px -12px); }
  to { clip-path: inset(-12px); }
}

@keyframes grow {
  from { transform: scaleY(0); }
}

@keyframes land {
  from { opacity: 0; transform: scale(0); }
}

@keyframes pulse {
  0% { opacity: 0.5; transform: scale(1); }
  55%, 100% { opacity: 0; transform: scale(3.2); }
}

@keyframes breathe {
  50% { opacity: 0.34; }
}

@media (prefers-reduced-motion: reduce) {
  .is-loading,
  .is-playing svg,
  .is-playing svg * {
    animation: none;
  }
}

@media print {
  .is-waiting svg {
    visibility: visible;
  }

  .is-playing svg,
  .is-playing svg * {
    animation: none;
  }
}
</style>
