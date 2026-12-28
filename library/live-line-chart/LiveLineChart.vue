<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, TransitionGroup, useId, useTemplateRef, watch } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartHover from '../_shared/ChartHover.vue'
import { enter, formatCompact, formatNumber, labelWidth, nearest, niceScale } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import type { ChartBackground } from '../_shared/chartExtras'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { useSmooth } from '../_shared/useSmooth'
import { addedTo, createHistory, tickLabels, timeSteps, toNumber } from './history'

// The line moves by itself, so it is drawn directly and not by Vue. Vue only
// draws what changes now and then: the large number, the labels and the table.
const props = withDefaults(defineProps<{
  /** The newest number. Every change adds a point. null means there is none: the line gets a gap. */
  value?: number | null
  /** The numbers so far, oldest first. New ones at the end are added when they arrive. */
  data?: Array<number | null>
  /** What the chart shows, for screen readers. */
  label: string
  /** Small text above the large number. */
  name?: string
  /** How many seconds are visible. */
  seconds?: number
  /** Seconds between the numbers that are in `data` at the start. */
  interval?: number
  /** Seconds the line needs to reach a new value. */
  smoothing?: number
  /** The scale always shows at least these two values. */
  range?: [number, number]
  /** Name of the pause button, for screen readers. */
  pauseLabel?: string
  height?: number
  curve?: 'smooth' | 'straight' | 'step'
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  /** Shows a placeholder until the first number is there. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  value: undefined, data: () => [], name: '', seconds: 60, interval: 1, smoothing: 1, range: undefined, pauseLabel: 'Pause', background: 'none', gridLines: 'solid', loading: false,
  height: 320, curve: 'smooth', grid: true, duration: 1.2, start: 85, format: undefined,
})

/** Seconds the scale and the visible time need to glide to a new size. */
const SCALE_SECONDS = 0.9
/** Seconds the line needs to catch up after a pause. */
const CATCH_UP_SECONDS = 0.9
/** With reduced motion the chart moves on once per this many ms. */
const STEP = 1000
/** The number changes at most once per this many ms, or nobody can read it. */
const READABLE = 200
/** Rows in the table for screen readers, and how often it changes (ms). */
const ROWS = 30
const TABLE_EVERY = 5000

const id = useId()
const color = chartColor(0)
const root = useTemplateRef<HTMLElement>('root')
const line = useTemplateRef<SVGPathElement>('line')
const reveal = useTemplateRef<SVGRectElement>('reveal')
const level = useTemplateRef<SVGLineElement>('level')
const dot = useTemplateRef<SVGGElement>('dot')
const ticksGroup = useTemplateRef<{ $el: SVGGElement }>('ticksGroup')

const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const paused = ref(false)
const inView = ref(false)
const tabVisible = ref(true)
const { add } = useRaf()
const { reduced } = useReducedMotion()

const view = () => Math.max(1, props.seconds) * 1000
const glide = () => reduced.value ? 0 : Math.max(0, props.smoothing) * 1000

// Times are in ms since the chart appeared. `clock` is the time at the right edge.
const history = createHistory()
let origin: number | undefined
let clock = 0
let visibleTime = view()
const now = () => origin === undefined ? 0 : performance.now() - origin

/** Everything there is right now, with the newest value at the right edge. */
function begin(end: number): void {
  const values = props.data.map(toNumber)
  const newest = toNumber(props.value)
  if (props.value !== undefined && !(values.length > 0 && Object.is(values.at(-1), newest))) values.push(newest)
  history.start(values, Math.max(0.01, props.interval) * 1000, end)
  history.settle(end)
}
begin(0)

// --- The scale -------------------------------------------------------------
const target = { min: 0, max: 1 }
const scale = { min: 0, max: 1 }
const ticks = shallowRef<Array<{ value: number, label: string }>>([])
let measured = ''

function aim(): void {
  const found = history.range(clock - visibleTime)
  const fixed = (props.range ?? []).filter(Number.isFinite)
  let low = Math.min(found?.[0] ?? Infinity, ...fixed)
  let high = Math.max(found?.[1] ?? -Infinity, ...fixed)
  const count = Math.max(2, Math.round(props.height / 75))
  const key = `${low} ${high} ${count}`
  if (key === measured) return
  measured = key
  if (low === high && low !== 0) {
    // One value, or a flat line: put it in the middle.
    const room = Math.abs(low) * 0.1
    low -= room
    high += room
  }
  const nice = niceScale(low, high, count)
  if (ticks.value.length > 0 && nice.min === target.min && nice.max === target.max && nice.ticks.length === ticks.value.length) return
  target.min = nice.min
  target.max = nice.max
  const labels = tickLabels(nice.ticks, formatCompact)
  ticks.value = found || fixed.length > 0 ? nice.ticks.map((value, i) => ({ value, label: labels[i]! })) : []
}
function snapScale(): void {
  visibleTime = view()
  aim()
  Object.assign(scale, target)
}
snapScale()

// Room for the labels. Only ever grows, so the chart doesn't move to and fro.
const gutter = shallowRef(0)
watch(ticks, (list) => {
  gutter.value = Math.max(gutter.value, Math.ceil((labelWidth(list.map(tick => tick.label)) + 14) / 8) * 8)
}, { immediate: true, flush: 'sync' })
const smoothGutter = useSmooth(() => [gutter.value])
const box = computed(() => ({ left: smoothGutter.value[0]!, right: width.value - 20, top: 12, bottom: props.height - 34 }))

const xTicks = computed(() => {
  const { left, right } = box.value
  const steps = timeSteps(Math.max(1, props.seconds), Math.max(1, Math.min(4, Math.floor((right - left) / 70))))
  return steps.map(ago => ({ at: right - ago / Math.max(1, props.seconds) * (right - left), label: agoLabel(ago) }))
})

function agoLabel(seconds: number): string {
  const total = Math.round(seconds)
  const rest = total % 60
  if (total === 0) return '0s'
  if (total < 120) return `−${total}s`
  return `−${Math.floor(total / 60)}m${rest > 0 ? ` ${rest}s` : ''}`
}

// --- Drawing ---------------------------------------------------------------
const toX = (t: number) => box.value.right - (clock - t) / visibleTime * (box.value.right - box.value.left)
const toY = (value: number) => box.value.bottom - (value - scale.min) / (scale.max - scale.min) * (box.value.bottom - box.value.top)
const precise = (value: number) => value.toFixed(3)

// The path stays the same while time passes: only its place changes.
let path = ''
let pathKey = ''
let pathBase = 0

function frame() {
  const { left, right } = box.value
  const plotWidth = Math.max(1, right - left)
  const key = [history.version, scale.min, scale.max, visibleTime, plotWidth, props.height, props.curve].join()
  if (key !== pathKey || clock > pathBase + visibleTime / 2) {
    pathKey = key
    pathBase = clock
    path = history.path(t => (t - pathBase) / visibleTime * plotWidth, toY, clock + visibleTime, props.curve)
  }
  // The entrance: the dot runs along what happened, until it arrives at now.
  const from = Math.min(right, Math.max(left, toX(history.first?.t ?? clock)))
  const head = from + (right - from) * enter(progress.value)
  const value = history.at(clock - (right - head) / plotWidth * visibleTime, props.curve)
  const known = Number.isFinite(value)
  const y = known ? toY(value) : 0
  return {
    path,
    move: `translate(${precise(toX(pathBase))} 0)`,
    shown: precise(Math.max(0, head)),
    level: `translate(0 ${precise(y)})`,
    levelEnd: precise(head),
    dot: `translate(${precise(head)} ${precise(y)}) scale(${precise(enter(progress.value * 4))})`,
    known: known ? 'visible' : 'hidden',
  }
}

/** Where a grid line is. Outside the plot it fades out. */
function place(value: number): { move: string, opacity: string } {
  const y = toY(value)
  const outside = Math.max(box.value.top - y, y - box.value.bottom, 0)
  return { move: `translate(0 ${precise(y)})`, opacity: Math.max(0, 1 - outside / 16).toFixed(2) }
}

/** Leaves alone what stays the same: writing it again costs time too. */
function set(element: Element, name: string, value: string): void {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value)
}

function draw(): void {
  if (!line.value || !reveal.value || !level.value || !dot.value) return
  const next = frame()
  set(line.value, 'd', next.path)
  set(line.value, 'transform', next.move)
  set(reveal.value, 'width', next.shown)
  set(level.value, 'transform', next.level)
  set(level.value, 'x2', next.levelEnd)
  set(dot.value, 'transform', next.dot)
  set(level.value, 'visibility', next.known)
  set(dot.value, 'visibility', next.known)
  for (const tick of ticksGroup.value?.$el.children ?? []) {
    const { move, opacity } = place(Number((tick as SVGElement).dataset.value))
    set(tick, 'transform', move)
    set(tick.firstElementChild!, 'opacity', opacity)
  }
}

// For the server HTML and the first moment in the browser. After that `draw` takes over.
const first = frame()

// --- Text ------------------------------------------------------------------
const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
const newest = shallowRef(history.last?.v ?? Number.NaN)
const marks = shallowRef(history.marks(-visibleTime, 0))
const rows = shallowRef(history.marks(-visibleTime, 0).slice(-ROWS).reverse().map(({ t, v }) => ({ ago: -t / 1000, v })))
const large = computed(() => show(newest.value))
const table = computed(() => ({
  columns: ['Time', props.name || 'Value'],
  rows: rows.value.map(({ ago, v }) => [agoLabel(ago), show(v)]),
}))

let numberTimer: ReturnType<typeof setTimeout> | undefined
let shownAt = 0
let marksTime = 0
let tableTime = 0

function showNewest(): void {
  clearTimeout(numberTimer)
  numberTimer = undefined
  shownAt = now()
  newest.value = history.last?.v ?? Number.NaN
}

/** The points you can point at, and now and then the table. */
function updateMarks(force = false): void {
  const time = now()
  if (!force && time - marksTime < 500) return
  marksTime = time
  const found = history.marks(clock - visibleTime, clock)
  if (force || found.length !== marks.value.length || found.at(-1)?.t !== marks.value.at(-1)?.t) marks.value = found
  if (!force && time - tableTime < TABLE_EVERY) return
  tableTime = time
  rows.value = found.slice(-ROWS).reverse().map(({ t, v }) => ({ ago: (clock - t) / 1000, v }))
}

// --- Pointing: the line waits while you read it ------------------------------
const held = computed(() => active.value !== null)
function locate(x: number): number | null {
  if (!held.value) updateMarks(true)
  return nearest(marks.value.map(({ t }) => toX(t)), x)
}
const tip = computed(() => {
  const mark = active.value === null ? undefined : marks.value[active.value]
  if (!mark) return null
  const { left, right } = box.value
  return {
    x: Math.min(right, Math.max(left, toX(mark.t))), y: toY(mark.v), title: agoLabel((clock - mark.t) / 1000),
    rows: [{ value: show(mark.v) }],
  }
})

/** The line at this place. It stands still while you point at it. */
function heightAt(x: number): number {
  const { left, right } = box.value
  return toY(history.at(clock - (right - x) / Math.max(1, right - left) * visibleTime, props.curve))
}

// --- Time --------------------------------------------------------------------
const seen = computed(() => inView.value && tabVisible.value)
const still = computed(() => paused.value || held.value)
let stopLoop: (() => void) | undefined
let stepTimer: ReturnType<typeof setInterval> | undefined
let startOfLoop: number | undefined
let behind = 0
let caughtUp = 1

/** Straight to how it is now, without moving. For when nobody can see it, and for steps. */
function jump(): void {
  clock = now()
  behind = 0
  caughtUp = 1
  history.settle(clock)
  history.prune(clock, clock, Math.max(visibleTime, view()))
  snapScale()
  updateMarks()
  draw()
}

function tick(time: number, deltaTime: number): void {
  // The time of the frame itself: steadier than asking what time it is.
  startOfLoop ??= now() - time * 1000
  caughtUp = Math.min(1, caughtUp + deltaTime / 1000 / CATCH_UP_SECONDS)
  const eased = caughtUp * caughtUp * (3 - 2 * caughtUp)
  clock = Math.max(clock, startOfLoop + time * 1000 - behind * (1 - eased))
  history.settle(clock)

  const part = 1 - Math.exp(-3 * deltaTime / (SCALE_SECONDS * 1000))
  visibleTime = Math.abs(view() - visibleTime) < 1 ? view() : visibleTime + (view() - visibleTime) * part
  aim()
  const close = (target.max - target.min) / 2000
  for (const edge of ['min', 'max'] as const) {
    const left = target[edge] - scale[edge]
    scale[edge] = Math.abs(left) < close ? target[edge] : scale[edge] + left * part
  }
  updateMarks()
  draw()
}

function stop(): void {
  stopLoop?.()
  clearInterval(stepTimer)
  stopLoop = stepTimer = startOfLoop = undefined
}

function run(wasSeen: boolean): void {
  stop()
  if (!seen.value || still.value || origin === undefined) return
  if (reduced.value) {
    jump()
    stepTimer = setInterval(jump, STEP)
    return
  }
  if (wasSeen) {
    // Continues where it was, and catches up quickly.
    clock = history.skip(clock, now(), visibleTime)
    behind = Math.max(0, now() - clock)
    caughtUp = 0
  } else {
    jump()
  }
  stopLoop = add(tick)
}
watch([seen, still, reduced], (_, [wasSeen]) => run(wasSeen), { flush: 'sync' })
// The number also stops while paused, but not while you point at the line.
watch([paused, seen], () => { if (!paused.value && seen.value) showNewest() })

function arrive(values: Array<number | null>): void {
  if (values.length === 0) return
  const time = now()
  history.add(values.map(toNumber), time, glide(), glide() || (reduced.value ? STEP : 0), Math.max(visibleTime, view()), clock, props.curve)
  history.prune(clock, time, Math.max(visibleTime, view()))
  if (!paused.value && seen.value) numberTimer ??= setTimeout(showNewest, Math.max(0, READABLE - time + shownAt))
}

/** Other data altogether: starts over with that. */
function replace(): void {
  if (!still.value) clock = now()
  begin(clock)
  snapScale()
  showNewest()
  active.value = null
  updateMarks(true)
  draw()
}

let previous = props.data.slice(-500)
watch(() => props.data.slice(-500), (next) => {
  const added = addedTo(previous, next)
  const before = previous
  previous = next
  if (added) arrive(added)
  else if (before.length > 0 || next.length > 0) replace()
})
watch(() => props.value, (value) => {
  // A website that gives both `data` and `value` means one new point, not two.
  if (value !== undefined && !Object.is(toNumber(value), history.last?.v)) arrive([value])
})
watch(() => props.interval, replace)
// What Vue changed around the line, also while it stands still.
watch([box, progress, ticks, () => props.curve, () => props.loading], () => { void nextTick(draw) })
watch([() => props.height, () => props.range, () => props.seconds], () => {
  if (stopLoop) return
  snapScale()
  void nextTick(draw)
})

let observer: IntersectionObserver | undefined
const onVisibility = () => { tabVisible.value = document.visibilityState !== 'hidden' }

onMounted(() => {
  origin = performance.now()
  onVisibility()
  document.addEventListener('visibilitychange', onVisibility)
  observer = new IntersectionObserver((entries) => { inView.value = entries.at(-1)?.isIntersecting ?? false })
  if (root.value) observer.observe(root.value)
})
onBeforeUnmount(() => {
  stop()
  clearTimeout(numberTimer)
  observer?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <div ref="root" class="remco-live-line-chart" :class="{ 'is-still': still || !seen }">
    <div class="top">
      <div class="now" :style="{ '--length': Math.max(4, large.length) }">
        <p v-if="name" class="name">{{ name }}</p>
        <p class="value">{{ large }}</p>
      </div>
      <button type="button" class="pause" :aria-label="pauseLabel" :aria-pressed="paused" @click="paused = !paused">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path v-if="paused" d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5Z" />
          <path v-else d="M4 3.5a.5.5 0 0 1 .5-.5h1.5a.5.5 0 0 1 .5.5v9a.5.5 0 0 1-.5.5h-1.5a.5.5 0 0 1-.5-.5ZM9.5 3.5a.5.5 0 0 1 .5-.5h1.5a.5.5 0 0 1 .5.5v9a.5.5 0 0 1-.5.5h-1.5a.5.5 0 0 1-.5-.5Z" />
        </svg>
      </button>
    </div>
    <ChartFrame
      v-model:width="width" v-model:progress="progress" v-model:active="active"
      :label :height :table :tip :locate :xs="marks.map(mark => toX(mark.t))" :count="marks.length" :duration :start :loading
    >
      <defs>
        <linearGradient :id="`${id}-fade`" gradientUnits="userSpaceOnUse" :x1="box.left" :x2="box.left + (box.right - box.left) * 0.14">
          <stop offset="0" stop-color="#fff" stop-opacity="0" />
          <stop offset="1" stop-color="#fff" />
        </linearGradient>
        <template v-if="gridLines === 'faded'">
          <linearGradient :id="`${id}-sides`" gradientUnits="userSpaceOnUse" :x1="box.left" :x2="box.right">
            <stop offset="0" stop-color="#fff" stop-opacity="0" />
            <stop offset="0.18" stop-color="#fff" />
            <stop offset="0.82" stop-color="#fff" />
            <stop offset="1" stop-color="#fff" stop-opacity="0" />
          </linearGradient>
          <!-- The numbers on the left stay as they are. -->
          <mask :id="`${id}-lines`" maskUnits="userSpaceOnUse" x="0" y="0" :width="width" :height>
            <rect x="0" y="0" :width="box.left - 2" :height fill="#fff" />
            <rect :x="box.left" y="0" :width="Math.max(0, box.right - box.left)" :height :fill="`url(#${id}-sides)`" />
          </mask>
        </template>
        <mask :id="`${id}-shown`" maskUnits="userSpaceOnUse" x="0" y="0" :width="width" :height>
          <rect ref="reveal" x="0" y="0" :width="first.shown" :height :fill="`url(#${id}-fade)`" />
        </mask>
      </defs>
      <ChartBehind v-bind="box" :background :to-y="toY" :x-of="() => undefined" />
      <TransitionGroup ref="ticksGroup" tag="g" :class="`is-${gridLines}`" :mask="gridLines === 'faded' ? `url(#${id}-lines)` : undefined" name="tick" aria-hidden="true">
        <g v-for="tickMark in ticks" :key="tickMark.value" class="tick" :data-value="tickMark.value" :transform="place(tickMark.value).move">
          <g>
            <line v-if="grid" class="grid" :class="{ 'is-zero': tickMark.value === 0 }" :x1="box.left" :x2="box.right" y1="0" y2="0" />
            <text :x="box.left - 10" dy="0.35em" text-anchor="end">{{ tickMark.label }}</text>
          </g>
        </g>
      </TransitionGroup>
      <ChartAxes v-bind="box" :x="xTicks" grid="none" :baseline="ticks.length > 0 ? undefined : box.bottom" />
      <line ref="level" class="level" :x1="box.left" :x2="first.levelEnd" y1="0" y2="0" :transform="first.level" :visibility="first.known" />
      <g :mask="`url(#${id}-shown)`">
        <path ref="line" class="line" :d="first.path" :transform="first.move" :stroke="color" />
      </g>
      <g ref="dot" :transform="first.dot" :visibility="first.known">
        <circle class="pulse" r="5" :fill="color" />
        <circle class="dot" r="6" :fill="color" />
      </g>
      <ChartHover :top="box.top" :bottom="box.bottom" :width :lines="[{ points: [], color, heightAt }]" />
    </ChartFrame>
  </div>
</template>

<style scoped>
.remco-live-line-chart {
  container-type: inline-size;
  min-width: 0;
  color: var(--remco-chart-ink, currentcolor);
}

.top {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: 20px;
}

.now {
  min-width: 0;
}

.name {
  margin: 0 0 6px;
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 13px;
  line-height: 1.4;
}

/* As large as you set, but always on one line. */
.value {
  margin: 0;
  font-size: min(var(--remco-live-line-chart-size, 64px), calc((100cqi - 60px) / var(--length) * 1.55));
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  letter-spacing: -0.035em;
  white-space: nowrap;
}

.pause {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  border: 1px solid var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  border-radius: 50%;
  background: none;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.2s ease;
}

.pause:hover {
  background: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
}

.pause:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 3px;
}

.pause svg {
  width: 16px;
  height: 16px;
  fill: currentcolor;
}

.line {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.grid {
  stroke: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
}

.grid.is-zero,
.level {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  stroke-dasharray: 2 5;
}

.tick text {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

/* The old labels leave first, so two different ones never overlap. */
.tick-enter-active {
  transition: opacity 0.35s ease 0.15s;
}

.tick-leave-active {
  transition: opacity 0.15s ease;
}

.tick-enter-from,
.tick-leave-to {
  opacity: 0;
}

.dot {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
}

.pulse {
  animation: remco-live-pulse 2.8s cubic-bezier(0.2, 0.6, 0.3, 1) infinite;
}

.is-still .pulse {
  opacity: 0;
  animation: none;
}

@keyframes remco-live-pulse {
  from {
    opacity: 0.45;
    transform: scale(1);
  }

  70%,
  to {
    opacity: 0;
    transform: scale(3.4);
  }
}

@media (prefers-reduced-motion: reduce) {
  .pulse {
    opacity: 0;
    animation: none;
  }

  .tick-enter-active,
  .tick-leave-active,
  .pause {
    transition: none;
  }
}

.is-dashed .grid {
  stroke-dasharray: 3 5;
}
</style>
