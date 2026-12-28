<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartFill from '../_shared/ChartFill.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import ChartFront from '../_shared/ChartFront.vue'
import { formatCompact, formatNumber, labelWidth, linear, niceScale, pickLabels } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { placeBand, placeNote } from '../_shared/chartExtras'
import type { ChartBackground, ChartBand, ChartNote } from '../_shared/chartExtras'
import { useSmooth } from '../_shared/useSmooth'
import { foldName, shorten, stepPath, stepProgress, stepsOf, wideAs, widestOf } from './steps'
import type { StepRow } from './steps'

const props = withDefaults(defineProps<{
  /** One object per step, such as { step: 'Sold', change: -40 }. With total: true it is a full bar with the running total. */
  data: StepRow[]
  /** The key with the name of each step. */
  x: string
  /** The key with the change: above or below zero. null leaves the place empty. */
  y: string
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  direction?: 'vertical' | 'horizontal'
  /** The thin lines from bar to bar. */
  connectors?: 'solid' | 'dashed' | 'none'
  /** Shows the number at every bar instead of the scale. Changes get a plus or minus. */
  values?: boolean
  /** Adds a total at the end, unless the last row is one. */
  total?: boolean
  totalLabel?: string
  upLabel?: string
  downLabel?: string
  /** For a total with a number of its own that differs from what the steps add up to. */
  differenceLabel?: string
  thickness?: number
  radius?: number
  fill?: 'solid' | 'pattern' | 'dither'
  /** A dashed line at this value. */
  target?: number
  targetLabel?: string
  /** How many of the last steps are an expectation. The total that is added after them is one too. */
  forecast?: number
  forecastLabel?: string
  /** For standing bars. */
  notes?: ChartNote[]
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  /** Always gets a number without a minus: the chart adds the sign. */
  format?: (value: number) => string
}>(), {
  height: 340, direction: 'vertical', connectors: 'solid', values: false, total: true, totalLabel: 'Total', upLabel: 'Increase', downLabel: 'Decrease', differenceLabel: 'Unexplained',
  thickness: 56, radius: 4, fill: 'solid', target: undefined, targetLabel: 'Target', forecast: 0, forecastLabel: 'Forecast', notes: () => [], bands: () => [], background: 'none',
  grid: true, gridLines: 'solid', loading: false, legend: true, duration: 1.8, start: 85, format: undefined,
})

const LINE = 15 // the height of a line of text
const SLANT = Math.SQRT1_2 // how much of a slanted name goes sideways, and down
const TOTAL = 'var(--remco-waterfall-chart-total, color-mix(in srgb, currentcolor 58%, var(--remco-chart-surface, Canvas)))'
const COLORS = {
  up: 'var(--remco-waterfall-chart-up, var(--remco-chart-1, #338ced))',
  down: 'var(--remco-waterfall-chart-down, var(--remco-chart-2, #e76624))',
  total: TOTAL, same: TOTAL, missing: TOTAL,
}

const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
const id = useId()

const horizontal = computed(() => props.direction === 'horizontal')
const steps = computed(() => stepsOf(props.data, props.x, props.y, props.total ? props.totalLabel : undefined))
const count = computed(() => steps.value.length)
const isForecast = (i: number) => props.forecast > 0 && i >= props.data.length - Math.round(props.forecast)

// --- Numbers as text ----------------------------------------------------------
const withSign = (value: number, format: (value: number) => string, plus: boolean) => `${value < 0 ? '−' : plus && value > 0 ? '+' : ''}${format(Math.abs(value))}`
const show = (value: number) => withSign(value, props.format ?? formatNumber, false)
const showChange = (value: number) => Number.isFinite(value) ? withSign(value, props.format ?? formatNumber, true) : '–'
const changeOf = (from: number, to: number) => Number((to - from).toPrecision(12))
const showEnd = (value: number, isTotal: boolean) => withSign(value, props.format ?? formatCompact, !isTotal)
const endTexts = computed(() => steps.value.map(step => step.kind === 'missing' ? '' : showEnd(changeOf(step.from, step.to), step.kind === 'total')))

// --- The scale and the room around the plot -----------------------------------
const reach = computed(() => {
  const ends = [...steps.value.flatMap(step => [step.from, step.to]), props.target ?? Number.NaN].filter(Number.isFinite)
  return { min: ends.reduce((a, b) => Math.min(a, b), 0), max: ends.reduce((a, b) => Math.max(a, b), 0) }
})
const nice = computed(() => niceScale(reach.value.min, reach.value.max))
/** When the numbers don't all fit, the scale is clearer than half of them. */
const hasEnds = computed(() => props.values && count.value > 0 && (horizontal.value
  ? props.height - 20 >= count.value * LINE && widestOf(endTexts.value) < width.value * 0.25
  : width.value >= count.value * (widestOf(endTexts.value) + 1)))
const scale = computed(() => hasEnds.value && reach.value.min !== reach.value.max ? { ...reach.value, ticks: [] } : { ...nice.value, ticks: hasEnds.value ? [] : nice.value.ticks })
const tickWidth = computed(() => labelWidth(scale.value.ticks.map(formatCompact)))

/** How much the texts at the ends stick out of a plot of about `size` pixels, before and after it. */
function roomFor(size: number): { low: number, high: number } {
  const { min, max } = scale.value
  const perUnit = Math.max(1, size) / (max - min || 1)
  let [low, high] = [0, 0]
  steps.value.forEach((step, i) => {
    if (step.kind === 'missing') return
    const before = step.kind === 'down' || (step.kind === 'total' && step.to < 0)
    const text = hasEnds.value ? (horizontal.value ? wideAs(endTexts.value[i]!) + 12 : 22) : 0
    if (before) low = Math.max(low, text - (step.to - min) * perUnit)
    else high = Math.max(high, text - (max - step.to) * perUnit)
    if (!horizontal.value && props.notes.some(note => note.at === step.name)) high = Math.max(high, 50 + (before ? 0 : text) - (max - Math.max(step.from, step.to)) * perUnit)
  })
  return { low, high }
}

// All from the final numbers, so nothing shakes during a glide.
const layout = computed(() => {
  const places = Math.max(1, count.value)
  const names = steps.value.map(step => step.name)
  if (horizontal.value) {
    const top = props.target === undefined ? 4 : 24
    const bottom = props.height - (hasEnds.value ? 4 : 34)
    const band = (bottom - top) / places
    const most = Math.min(3, Math.max(1, Math.floor(band / LINE)))
    const labels = pickLabels(count.value, bottom - top, LINE).map(i => ({ i, lines: foldName(names[i]!, width.value * 0.36, most).lines }))
    const namesAt = widestOf(labels.flatMap(label => label.lines))
    const side = widestOf(endTexts.value) + 12
    const { low, high } = roomFor(width.value - namesAt - 14 - side * 2)
    return { left: namesAt + 14 + low, right: width.value - Math.max(high, tickWidth.value / 2, 4), top, bottom, band, labels, namesAt, slanted: false }
  }
  let left = hasEnds.value ? 0 : tickWidth.value + 14
  const right = width.value - (hasEnds.value ? 0 : 4)
  const folded = names.map((name, i) => ({ i, ...foldName(name, (right - left) / places - 6, 3) }))
  const slanted = folded.some(name => !name.whole)
  let labels: Array<{ i: number, lines: string[] }> = folded
  let below = 34 + (folded.reduce((most, name) => Math.max(most, name.lines.length), 1) - 1) * LINE
  if (slanted) {
    // Slanted, because in a waterfall every step needs its name. The first ones may need some room on the left.
    const longest = Math.min(104, props.height * 0.3)
    const picked = pickLabels(count.value, right - left, 21)
    const needed = Math.max(0, ...picked.map((i) => {
      const before = (i + 0.5) / places
      return (Math.min(longest, wideAs(names[i]!)) * SLANT + 6 - left - before * (right - left)) / (1 - before)
    }))
    left += Math.min(needed, width.value * 0.14)
    const band = (right - left) / places
    labels = picked.map(i => ({ i, lines: [shorten(names[i]!, Math.min(longest, (left + (i + 0.5) * band - 4) / SLANT))] }))
    below = widestOf(labels.flatMap(label => label.lines)) * SLANT + 20
  }
  const { low, high } = roomFor(props.height - below - 10 - 44)
  return { left, right, top: Math.max(10, high), bottom: props.height - below - low, band: (right - left) / places, labels, namesAt: props.height - below + 22, slanted }
})

// --- Everything that glides: the scale, the number of steps, and two numbers per bar ---
const HEAD = 3
const smooth = useSmooth(() => [scale.value.min, scale.value.max, Math.max(1, count.value), ...steps.value.flatMap(step => [step.from, step.to])])
const toValue = computed(() => {
  const { left, right, top, bottom } = layout.value
  const place = linear([smooth.value[0]!, smooth.value[1]!], horizontal.value ? [left, right] : [bottom, top])
  // When the scale glides from thousands to billions, a bar can be very far outside the plot.
  return (value: number) => Math.max(-9999, Math.min(9999, place(value)))
})
const zeroAt = computed(() => toValue.value(0))
const across = computed(() => horizontal.value ? { from: layout.value.top, to: layout.value.bottom } : { from: layout.value.left, to: layout.value.right })
const band = computed(() => (across.value.to - across.value.from) / smooth.value[2]!)
const thick = computed(() => Math.max(0.5, Math.min(props.thickness, band.value * 0.72)))
const gliding = computed(() => smooth.value[2] !== Math.max(1, count.value))
const centre = (i: number) => across.value.from + (i + 0.5) * band.value

const marks = computed(() => {
  // Where the bar before this one is now, and where it will end.
  let now = 0
  let target = 0
  let first = true
  return steps.value.flatMap((step, i) => {
    const [from, to] = [smooth.value[HEAD + i * 2]!, smooth.value[HEAD + i * 2 + 1]!]
    if (step.kind === 'missing' || !Number.isFinite(to)) return []
    const grown = stepProgress(progress.value, i, count.value)
    let [base, end] = [from, to]
    if (step.kind === 'total' && !first) {
      // Reaches down to zero from where the last step ended.
      base = to * (1 - grown.bar)
    } else {
      // Moves along with the end of the bar before it.
      if (step.kind !== 'total') base += now - target
      end = base + (to - from) * grown.bar
    }
    now = end
    target = to
    first = false
    const [low, high] = [toValue.value(base), toValue.value(end)]
    const side = centre(i) - thick.value / 2
    const flat = Math.abs(high - low) < 1 && grown.bar > 0.6
    const before = step.kind === 'down' || (step.kind === 'total' && step.to < 0)
    return [{
      i, step, base: low, end: high, grown, before, value: changeOf(from, to), later: isForecast(i),
      // A step of zero is still a step: a thin line.
      d: flat ? stepPath(high - 1, high + 1, side, thick.value, 0, horizontal.value) : stepPath(low, high, side, thick.value, props.radius, horizontal.value),
      arrow: props.fill === 'solid' && !isForecast(i) && (step.kind === 'up' || step.kind === 'down') && thick.value >= 16 ? arrowAt(low, high, centre(i)) : '',
    }]
  })
})

/** A small arrow at the end of a change, so its direction doesn't depend on the colour. */
function arrowAt(from: number, to: number, middle: number): string {
  if (Math.abs(to - from) < 20) return ''
  const way = Math.sign(to - from)
  const [tip, foot] = [to - way * 8, to - way * 12]
  return horizontal.value ? `M${foot},${middle - 4}L${tip},${middle}L${foot},${middle + 4}` : `M${middle - 4},${foot}L${middle},${tip}L${middle + 4},${foot}`
}

const links = computed(() => props.connectors === 'none'
  ? []
  : marks.value.slice(0, -1).flatMap((mark, n) => {
      const from = centre(mark.i) + thick.value / 2
      const to = centre(marks.value[n + 1]!.i) - thick.value / 2
      // Across a missing step it waits for the step after that.
      const drawn = from + (to - from) * mark.grown.connector
      return mark.grown.connector > 0 ? [{ i: mark.i, at: mark.end, from, to: drawn }] : []
    }))

/** While it counts, a number has as many decimals as the final one. */
function counting(value: number, final: number): number {
  return Number(value.toFixed(Math.min(6, String(final).split('.')[1]?.length ?? 0)))
}
const ends = computed(() => hasEnds.value
  ? marks.value.map(({ i, step, end, before, value, grown }) => ({
      i, opacity: grown.bar, text: showEnd(counting(value, changeOf(step.from, step.to)), step.kind === 'total'),
      x: horizontal.value ? end + (before ? -8 : 8) : centre(i),
      y: horizontal.value ? centre(i) : end + (before ? 13 : -11),
      anchor: horizontal.value ? (before ? 'end' : 'start') : 'middle',
    }))
  : [])

const nameLabels = computed(() => {
  const { labels, namesAt, slanted } = layout.value
  return labels.flatMap(({ i, lines }): Array<{ key: string, text: string, x: number, y: number, turn?: string }> => {
    const middle = centre(i)
    if (middle > across.value.to) return []
    if (horizontal.value) return lines.map((text, l) => ({ key: `${i}-${l}`, text, x: namesAt, y: middle + (l - (lines.length - 1) / 2) * LINE }))
    if (slanted) return lines.map((text, l) => ({ key: `${i}-${l}`, text, x: middle + 3, y: namesAt - 8, turn: `rotate(-45 ${middle + 3} ${namesAt - 8})` }))
    return lines.map((text, l) => ({ key: `${i}-${l}`, text, x: middle, y: namesAt + l * LINE }))
  })
})
const nameAnchor = computed(() => horizontal.value || layout.value.slanted ? 'end' : 'middle')

const ticks = computed(() => {
  const all = scale.value.ticks
  const space = (layout.value.right - layout.value.left) / Math.max(1, all.length - 1)
  // Labels below the plot need room beside each other. Skips some, never zero.
  const every = horizontal.value ? Math.max(1, Math.ceil((tickWidth.value + 8) / space)) : 1
  const { from, to } = horizontal.value ? { from: layout.value.left, to: layout.value.right } : { from: layout.value.top, to: layout.value.bottom }
  return all.filter((_, i) => (i - all.indexOf(0)) % every === 0)
    .map(value => ({ at: toValue.value(value), label: formatCompact(value) }))
    // During a glide the new scale starts outside the plot, or with everything on one line.
    .filter(({ at }, i, list) => at > from - 1 && at < to + 1 && at !== list[i - 1]?.at)
})

// --- Pointing -----------------------------------------------------------------
function locate(x: number, y: number): number | null {
  if (count.value === 0) return null
  const at = ((horizontal.value ? y : x) - across.value.from) / layout.value.band
  return Math.max(0, Math.min(count.value - 1, Math.floor(at)))
}
const tip = computed(() => {
  const i = active.value
  const step = i === null ? undefined : steps.value[i]
  if (i === null || !step) return null
  const after = { value: show(step.after), label: props.totalLabel }
  const color = COLORS[step.kind]
  const names = { up: props.upLabel, down: props.downLabel, same: undefined, missing: undefined, total: undefined }
  const rows = step.kind === 'total'
    ? [{ ...after, color }, ...step.difference === 0 ? [] : [{ value: showChange(step.difference), label: props.differenceLabel }]]
    : [{ value: showChange(changeOf(step.from, step.to)), label: names[step.kind], color }, after]
  const title = isForecast(i) ? `${step.name} · ${props.forecastLabel}` : step.name
  const mark = marks.value.find(one => one.i === i)
  const [base, end] = mark ? [mark.base, mark.end] : [toValue.value(step.after), toValue.value(step.after)]
  const middle = centre(i)
  const half = thick.value / 2
  if (horizontal.value) {
    // Below the bar in the upper half and above it in the lower half, so it stays visible.
    const about = 46 + rows.length * 19
    const edge = middle > props.height / 2 ? middle - half - 6 - about : middle + half + 6
    const y = about < props.height * 0.7 ? edge / (1 - about / props.height) : middle
    return { x: Math.max(base, end), y: Math.max(0, Math.min(props.height, y)), title, rows }
  }
  // Beside the bar. The tooltip opens towards the middle of the chart.
  const x = middle > width.value / 2 ? Math.max(width.value / 2 + 0.1, middle - half) : Math.min(width.value / 2, middle + half)
  return { x, y: Math.min(base, end), title, rows }
})
const table = computed(() => ({
  columns: [props.x, props.y, props.totalLabel],
  rows: steps.value.map(step => [step.name, step.kind === 'total' ? (step.difference === 0 ? '' : `${props.differenceLabel} ${showChange(step.difference)}`) : showChange(changeOf(step.from, step.to)), show(step.after)]),
}))

const kinds = computed(() => (['up', 'down', 'total'] as const).filter(kind => steps.value.some(step => step.kind === kind)))
const KIND_LABELS = computed(() => ({ up: props.upLabel, down: props.downLabel, total: props.totalLabel }))
const isDimmed = (i: number) => focused.value !== null ? steps.value[i]?.kind !== kinds.value[focused.value] : active.value !== null && active.value !== i

// --- What goes behind and in front of the bars --------------------------------
const plot = computed(() => ({ left: layout.value.left, right: layout.value.right, top: layout.value.top, bottom: layout.value.bottom, horizontal: horizontal.value }))
function xOf(name: string | number, side: 'from' | 'to'): number | undefined {
  const i = steps.value.findIndex(step => step.name === String(name))
  return i === -1 ? undefined : centre(i) + (side === 'from' ? -0.5 : 0.5) * band.value
}
const goal = computed(() => typeof props.target === 'number' && Number.isFinite(props.target) && count.value > 0
  ? { at: toValue.value(props.target), label: props.targetLabel, value: showEnd(props.target, true) }
  : null)
/** The bars and their numbers: the name of the target stays off them. */
const inWay = computed(() => goal.value && !horizontal.value
  ? marks.value.map(({ i, base, end, before }) => {
      const number = hasEnds.value ? 22 : 0
      const half = Math.max(thick.value, hasEnds.value ? band.value : 0) / 2
      return { left: centre(i) - half, right: centre(i) + half, top: Math.min(base, end) - (before ? 0 : number), bottom: Math.max(base, end) + (before ? number : 0) }
    })
  : [])
/** ChartFront may use the room above the plot, for notes and for the name of a target from top to bottom. */
const front = computed(() => ({ ...plot.value, top: horizontal.value ? layout.value.top - (goal.value ? 20 : 0) : 0 }))
const notePlaces = computed(() => {
  if (horizontal.value) return []
  const taken: Array<{ x: number, y: number, half: number }> = []
  return props.notes.flatMap((note) => {
    const mark = marks.value.find(({ step }) => step.name === note.at)
    if (!mark) return []
    // Above the number, when there is one on top of the bar.
    const point = { x: centre(mark.i), y: Math.min(mark.base, mark.end) - (hasEnds.value && !mark.before ? 24 : 0) }
    const { x, y } = placeNote(point, note.text, front.value)
    const half = wideAs(note.text) / 2 + 3
    // Two texts on top of each other can't be read: then the first one stays.
    if (taken.some(other => Math.abs(other.x - x) < other.half + half && Math.abs(other.y - y) < 16)) return []
    taken.push({ x, y, half })
    return [{ ...point, text: note.text, color: COLORS[mark.step.kind] }]
  })
})

/** The text of a band along the scale goes where no bar is: the first bar would nearly always hide it. */
const bandLabels = computed(() => props.bands.flatMap((band, key) => {
  const area = band.label && band.axis !== 'x' ? placeBand(band, plot.value, toValue.value, xOf, horizontal.value) : null
  if (!area) return []
  const text = band.label!
  const wide = wideAs(text)
  if (area.right - area.left < wide + 16 || area.bottom - area.top < 20) return []
  const half = thick.value / 2
  const isFree = (x: number, y: number) => marks.value.every(({ i, base, end }) => {
    const [low, high] = [Math.min(base, end) - 3, Math.max(base, end) + 3]
    const [near, far] = [centre(i) - half - 3, centre(i) + half + 3]
    return horizontal.value ? x > high || x + wide < low || y - 8 > far || y + 8 < near : x > far || x + wide < near || y - 8 > high || y + 8 < low
  })
  const [left, top] = [area.left + 8, area.top + 13]
  const room = horizontal.value ? area.bottom - top - 8 : area.right - left - wide - 4
  const move = Array.from({ length: Math.max(1, Math.ceil(room / 4)) }, (_, n) => n * 4).find(by => horizontal.value ? isFree(left, top + by) : isFree(left + by, top)) ?? 0
  return [{ key, text, x: left + (horizontal.value ? 0 : move), y: top + (horizontal.value ? move : 0) }]
}))
const plainBands = computed(() => props.bands.map(band => band.axis === 'x' ? band : { ...band, label: undefined }))

function paintOf(kind: 'up' | 'down' | 'total' | 'same' | 'missing', later: boolean): string {
  const own = kind === 'up' || kind === 'down' ? kind : 'total'
  if (later) return `url(#${id}-stripes-${own})`
  // Totals stay solid: that keeps them apart from the changes.
  if (props.fill === 'solid' || own === 'total') return COLORS[own]
  return `url(#${id}-${props.fill === 'pattern' ? 'stripes' : 'squares'}-${own})`
}
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
    class="remco-waterfall-chart" :label :height :table :tip :locate :count :duration :start :loading placeholder="bars"
    :legend="legend && kinds.length > 1 ? kinds.map(kind => ({ label: KIND_LABELS[kind], color: COLORS[kind] })) : []"
  >
    <defs>
      <template v-if="fill === 'pattern' || forecast > 0">
        <ChartFill :id="`${id}-stripes-up`" kind="pattern" :color="COLORS.up" />
        <ChartFill :id="`${id}-stripes-total`" kind="pattern" :color="COLORS.total" />
        <!-- The stripes of a minus lean the other way. -->
        <ChartFill :id="`${id}-base-down`" kind="pattern" :color="COLORS.down" />
        <pattern :id="`${id}-stripes-down`" :href="`#${id}-base-down`" patternTransform="rotate(-45)" />
      </template>
      <template v-if="fill === 'dither'">
        <ChartFill :id="`${id}-squares-up`" kind="dither" :color="COLORS.up" :top="layout.top" :bottom="layout.bottom" :from="0.8" :to="0.8" />
        <ChartFill :id="`${id}-squares-down`" kind="dither" :color="COLORS.down" :top="layout.top" :bottom="layout.bottom" :from="0.5" :to="0.5" />
      </template>
      <!-- Steps that slide in when the data gets longer. -->
      <clipPath :id="`${id}-clip`">
        <rect v-if="horizontal" x="0" :y="layout.top" :width :height="Math.max(0, layout.bottom - layout.top)" />
        <rect v-else :x="layout.left" y="0" :width="Math.max(0, layout.right - layout.left)" :height />
      </clipPath>
    </defs>
    <ChartBehind v-bind="plot" :background :bands="plainBands" :to-y="toValue" :x-of="xOf" />
    <ChartAxes
      :lines="gridLines" :left="layout.left" :right="layout.right" :top="layout.top" :bottom="layout.bottom"
      :x="horizontal ? ticks : []" :y="horizontal ? [] : ticks" :grid="grid ? (horizontal ? 'x' : 'y') : 'none'"
    />
    <g :clip-path="gliding ? `url(#${id}-clip)` : undefined">
      <template v-for="mark in marks" :key="mark.i">
        <path
          class="bar" :class="{ 'is-dimmed': isDimmed(mark.i), 'is-forecast': mark.later }" :data-kind="mark.step.kind"
          :d="mark.d" :fill="paintOf(mark.step.kind, mark.later)" :stroke="mark.later ? COLORS[mark.step.kind] : undefined"
        />
        <path v-if="mark.arrow" class="arrow" :class="{ 'is-dimmed': isDimmed(mark.i) }" :d="mark.arrow" />
      </template>
      <line
        v-for="link in links" :key="link.i" class="connector" :class="`is-${connectors}`"
        :x1="horizontal ? link.at : link.from" :x2="horizontal ? link.at : link.to" :y1="horizontal ? link.from : link.at" :y2="horizontal ? link.to : link.at"
      />
    </g>
    <line v-if="horizontal" class="zero" :x1="zeroAt" :x2="zeroAt" :y1="layout.top" :y2="layout.bottom" />
    <line v-else class="zero" :x1="layout.left" :x2="layout.right" :y1="zeroAt" :y2="zeroAt" />
    <text
      v-for="name in nameLabels" :key="name.key" class="name" :class="{ 'is-slanted': name.turn }"
      :x="name.x" :y="name.y" dy="0.35em" :transform="name.turn" :text-anchor="nameAnchor"
    >{{ name.text }}</text>
    <text v-for="band in bandLabels" :key="band.key" class="band-name" :x="band.x" :y="band.y" dy="0.35em">{{ band.text }}</text>
    <ChartFront v-bind="front" :notes="notePlaces" :goal :marks="inWay" :ready="progress === 1" />
    <g :clip-path="gliding ? `url(#${id}-clip)` : undefined">
      <g v-for="end in ends" :key="end.i" :opacity="end.opacity">
        <text class="value" :class="{ 'is-dimmed': isDimmed(end.i) }" :x="end.x" :y="end.y" dy="0.35em" :text-anchor="end.anchor">{{ end.text }}</text>
      </g>
    </g>
  </ChartFrame>
</template>

<style scoped>
.bar,
.arrow,
.value {
  transition: opacity 0.35s ease;
}

.is-dimmed {
  opacity: 0.3;
}

.bar.is-forecast {
  stroke-dasharray: 4 3;
}

.arrow {
  fill: none;
  stroke: var(--remco-waterfall-chart-arrow, #fff);
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.connector {
  stroke: var(--remco-waterfall-chart-connector, color-mix(in srgb, currentcolor 60%, transparent));
  shape-rendering: crispedges;
}

.connector.is-dashed {
  stroke-dasharray: 3 3;
}

.zero {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  shape-rendering: crispedges;
}

.name,
.band-name,
.value {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.band-name,
.value {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 3;
  stroke-linejoin: round;
  paint-order: stroke;
}

.value {
  fill: currentcolor;
  font-weight: 600;
}
</style>
