<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import ChartFill from '../_shared/ChartFill.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { easeOut, formatCompact, formatNumber, labelWidth, linear, niceScale, onCircle } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'
import { arcLine, areaPath, boxAround, curvePath, direction, dotPath, fitCircle, hourOf, outside, perDot, pickNames, rayLine, reachOf, spansOf, touches, wedge } from './radial'
import type { Box } from './radial'
import RadialHover from './RadialHover.vue'

const props = withDefaults(defineProps<{
  /** One object per moment, such as { month: 'Jan', visitors: 120 }. null leaves the place empty. */
  data: Array<Record<string, string | number | null>>
  /** The key with the name of each moment. */
  x: string
  series: Array<{ key: string, label?: string, color?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  shape?: 'bars' | 'dots' | 'line' | 'area' | 'rings'
  /** How much of the circle is used, in degrees. Rings use at most 270, so there is room for the names. */
  sweep?: number
  /** Where it starts, in degrees. 0 is the top, 90 the right. */
  turn?: number
  /** Size of the empty middle, in % of the circle. */
  hole?: number
  /** Hours around the circle instead of the names. The data is one whole day, or twelve hours. */
  clock?: boolean
  /** Puts the series on top of each other. For dots: a column of dots. Lines never stack. */
  stack?: boolean
  /** A quiet second line. The key of its numbers, or true for the first numbers that are not in `series`. */
  compare?: boolean | string
  compareLabel?: string
  /** The name of the current moment. It gets a hand, like a clock. */
  now?: string
  /** Text in the middle. Empty shows the value of `now`. */
  center?: string
  /** Small text below it. */
  caption?: string
  /** Shows the value of each moment. With one series, or with `stack`. */
  values?: boolean
  /** A dashed line at this value. */
  target?: number
  targetLabel?: string
  /** solid, slanted stripes, or small squares. */
  fill?: 'solid' | 'pattern' | 'dither'
  grid?: boolean
  gridLines?: ChartGridLines
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  height: 380, shape: 'bars', sweep: 360, turn: 0, hole: 42, clock: false, stack: false, compare: false, compareLabel: 'Before', now: '', center: '', caption: '',
  values: false, target: undefined, targetLabel: 'Target', fill: 'solid', grid: true, gridLines: 'solid', loading: false, legend: true, duration: 1.6, start: 85, format: undefined,
})

const TEXT = 14 // the height of a line of text
const LAG = 0.3 // how long one moment takes to grow, as part of the way around
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
const id = useId()

// --- The numbers -----------------------------------------------------------------
const isRings = computed(() => props.shape === 'rings')
const isLine = computed(() => props.shape === 'line' || props.shape === 'area')
const stacked = computed(() => props.stack && props.shape !== 'line')
/** One dot per moment, whose size is the value. */
const sized = computed(() => props.shape === 'dots' && !props.stack)

const count = computed(() => props.data.length)
/** The active moment. The frame only lets go of it after shorter data has been drawn. */
const pointed = computed(() => active.value !== null && active.value < count.value ? active.value : null)
const names = computed(() => props.data.map(row => String(row[props.x] ?? '')))
const lines = computed(() => props.series.map((line, i) => ({ ...line, label: line.label ?? line.key, color: chartColor(i, line.color) })))
const toNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN
const numbers = computed(() => props.data.map(row => props.series.map(({ key }) => toNumber(row[key]))))
const compareKey = computed(() => {
  if (!props.compare) return ''
  const has = (key: string) => props.data.some(row => Number.isFinite(row[key]))
  if (typeof props.compare === 'string') return has(props.compare) ? props.compare : ''
  return Object.keys(props.data[0] ?? {}).find(key => key !== props.x && !props.series.some(line => line.key === key) && has(key)) ?? ''
})
const before = computed(() => compareKey.value ? props.data.map(row => toNumber(row[compareKey.value])) : [])
const spans = computed(() => numbers.value.map(row => spansOf(row, stacked.value)))
/** What a moment is worth as one number. NaN when there are several numbers side by side. */
const totals = computed(() => numbers.value.map((row) => {
  if (props.series.length === 1) return row[0]!
  const known = row.filter(Number.isFinite)
  return stacked.value && known.length > 0 ? Number(known.reduce((sum, value) => sum + value, 0).toPrecision(12)) : Number.NaN
}))
const single = computed(() => props.series.length === 1 || stacked.value)

const goal = computed(() => sized.value || count.value === 0 ? Number.NaN : toNumber(props.target))
const scale = computed(() => {
  const ends = [...spans.value.flat().map(span => span.to), ...before.value, goal.value].filter(Number.isFinite)
  return niceScale(ends.reduce((a, b) => Math.min(a, b), 0), ends.reduce((a, b) => Math.max(a, b), 0), 6)
})
const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
const showShort = (value: number) => Number.isFinite(value) ? (props.format ?? formatCompact)(value) : ''

// --- The places around the circle, in turns ----------------------------------------
const swept = computed(() => Math.min(isRings.value ? 270 : 360, Math.max(90, props.sweep || 0)) / 360)
const from = computed(() => (((props.turn || 0) / 360) % 1 + 1) % 1)
const round = computed(() => swept.value > 0.999)
const dial = computed(() => {
  if (!props.clock || isRings.value || count.value === 0) return null
  const hours = names.value.map(hourOf)
  const size = count.value === 12 && hours.every(hour => !(hour > 12)) ? 12 : 24
  // A bar stands between two hours. A point of a line is on the hour itself.
  return { size, first: (hours[0] || 0) % size, half: isLine.value ? 0 : 0.5 }
})
const begin = computed(() => round.value && dial.value
  ? (from.value + dial.value.first / dial.value.size + dial.value.half / count.value) % 1
  : from.value)
/** The angle of a moment. Places between two moments work too. */
const turnOf = (i: number, of = count.value) => begin.value + (round.value ? i : i + 0.5) * swept.value / Math.max(1, of)
const hourPlaces = computed(() => {
  if (!dial.value) return []
  const { size, first, half } = dial.value
  const start = Math.ceil(first)
  return Array.from({ length: size }, (_, i) => {
    const hour = (start + i) % size
    return { hour, turn: turnOf((start + i - first) * count.value / size - half), text: size === 12 ? String(hour || 12) : String(hour).padStart(2, '0') }
  })
})

// --- The size of the circle: as large as the texts around it allow -------------------
const short = (name: string, most: number) => name.length > most ? `${name.slice(0, Math.max(1, most - 1)).trimEnd()}…` : name
const nowAt = computed(() => props.now === '' ? -1 : names.value.indexOf(props.now))
const showValues = computed(() => props.values && single.value && count.value > 0)
const valueWidth = computed(() => showValues.value ? labelWidth(totals.value.map(showShort)) : 0)
const ticks = computed(() => {
  if (sized.value || !props.grid) return []
  const zero = scale.value.ticks.indexOf(0)
  return scale.value.ticks.map((value, i) => ({ value, text: formatCompact(value), wide: labelWidth([formatCompact(value)], 11), step: i - zero }))
})
const holeOf = (radius: number) => Math.max(2, radius * Math.min(90, Math.max(0, props.hole)) / 100)
const radiusIn = (radius: number, value: number) => linear([scale.value.min, scale.value.max], [holeOf(radius), radius])(value)
/** With values at their ends, the longest rings leave room for them. */
const arcIn = (radius: number) => showValues.value && ringSize(radius) >= 10 ? Math.max(swept.value * 0.5, swept.value - Math.atan((valueWidth.value + 10) / holeOf(radius)) / (Math.PI * 2)) : swept.value

/** How far outwards the marks of each moment go, as a value. */
const tops = computed(() => spans.value.map(row => row.reduce((most, span) => span.to > most ? span.to : most, 0)))
/** The middle of the ring where the value of a moment stands. */
function valueAt(radius: number, i: number, reach: number): number {
  if (sized.value) return (radius + holeOf(radius)) / 2
  return totals.value[i]! < 0 ? radiusIn(radius, totals.value[i]!) - 4 - reach : radiusIn(radius, tops.value[i]!) + 4 + reach
}
function namesAround(radius: number) {
  const away = radius + (dial.value ? 11 : 8)
  // Names make room for the values of the longest marks.
  const beyond = (turn: number, i: number) => {
    if (!showValues.value) return away
    const reach = reachOf(turn, valueWidth.value, TEXT)
    return Math.max(away, 4 + reach + (dial.value ? radiusIn(radius, Math.max(...tops.value)) + 4 + reach : valueAt(radius, i, reach)))
  }
  const all = dial.value
    ? hourPlaces.value.map(({ turn, text }, i) => ({ i, turn, text }))
    : names.value.map((name, i) => ({ i, turn: turnOf(i), text: short(name, Math.min(18, Math.max(4, Math.floor(width.value / 45)))) }))
  const placed = all.map((name) => {
    const wide = labelWidth([name.text])
    const { x, y } = outside(beyond(name.turn, name.i), name.turn, wide, TEXT)
    return { ...name, x, y, box: boxAround(x, y, wide, TEXT) }
  })
  if (dial.value) {
    // Every hour of a small clock, and else every third or sixth.
    const every = (step: number) => placed.filter(({ i }) => hourPlaces.value[i]!.hour % step === 0)
    return [dial.value.size === 12 ? 1 : 3, 3, 6, 12].map(every).find(some => some.every((a, i) => some.slice(i + 1).every(b => !touches(a.box, b.box, 3)))) ?? every(24)
  }
  return pickNames(placed.map(name => name.box), round.value, nowAt.value).map(i => placed[i]!)
}
/** The scale. Beside the start of a half circle, on the lines of a whole one. */
function scaleAround(radius: number) {
  if (isRings.value || ticks.value.length === 0) return []
  const wide = Math.max(...ticks.value.map(tick => tick.wide))
  const between = (radius - holeOf(radius)) / Math.max(1, ticks.value.length - 1)
  const edge = begin.value - (round.value ? 0.5 / count.value : 0)
  const step = Math.max(1, Math.ceil(ticks.value.length / 4), Math.ceil((2 * reachOf(edge, wide, TEXT) + 6) / Math.max(1, between)))
  const back = round.value ? { x: 0, y: 0 } : direction(edge - 0.25)
  const aside = 7 + reachOf(edge - 0.25, wide, 12)
  return ticks.value.filter(tick => tick.step % step === 0 && (!round.value || tick.value !== 0 || scale.value.min < 0))
    // The outer one would stand on the tick of the clock.
    .filter(tick => !round.value || !dial.value || radiusIn(radius, tick.value) < radius - 10).map((tick) => {
    const { x, y } = onCircle(0, 0, radiusIn(radius, tick.value), edge)
    return { ...tick, x: x + back.x * aside, y: y + back.y * aside, box: boxAround(x + back.x * aside, y + back.y * aside, tick.wide, 12) }
  })
}
const ringSize = (radius: number, of = count.value) => (radius - holeOf(radius)) / Math.max(1, of)
/** The names of rings stand before their start, turned along with it. */
function ringNames(radius: number) {
  const size = ringSize(radius)
  const step = Math.max(1, Math.ceil(13 / size))
  const [out, back] = [direction(from.value), direction(from.value - 0.25)]
  const over = from.value > 0.25 && from.value < 0.75
  return names.value.map((name, i) => {
    const text = short(name, Math.min(18, Math.max(3, Math.floor(Math.min(width.value, props.height) * 0.32 / 7))))
    const far = radius - (i + 0.5) * size
    const [x, y] = [out.x * far + back.x * 10, out.y * far + back.y * 10]
    const wide = labelWidth([text])
    const [a, b] = [Math.abs(back.x) * wide + Math.abs(out.x) * TEXT, Math.abs(back.y) * wide + Math.abs(out.y) * TEXT]
    return { i, text, x, y, box: boxAround(x + back.x * wide / 2, y + back.y * wide / 2, a, b), turned: `rotate(${(from.value * 360 + (over ? 180 : 0)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`, anchor: over ? 'start' : 'end' }
  }).filter(({ i }) => i % step === 0 || i === nowAt.value).filter(({ i }) => i === nowAt.value || nowAt.value < 0 || Math.abs(i - nowAt.value) * size >= 12)
}
/** The scale of rings, around the outside. */
function ringScale(radius: number, arc: number) {
  if (!isRings.value) return []
  const taken: Box[] = []
  const mark = goalAt(radius, arc)
  if (mark) taken.push(mark.box)
  return ticks.value.flatMap((tick) => {
    const turn = from.value + linear([scale.value.min, scale.value.max], [0, arc])(tick.value)
    const { x, y } = outside(radius + 6, turn, tick.wide, 12)
    const box = boxAround(x, y, tick.wide, 12)
    if (taken.some(other => touches(box, other, 5))) return []
    taken.push(box)
    return [{ ...tick, turn, x, y, box }]
  })
}
/** The dashed line of the target, with its name where there is room. */
function goalAt(radius: number, arc: number) {
  if (!Number.isFinite(goal.value)) return null
  const text = [props.targetLabel, showShort(goal.value)].filter(Boolean).join(' ')
  const wide = labelWidth([text])
  if (isRings.value) {
    const turn = from.value + linear([scale.value.min, scale.value.max], [0, arc])(goal.value)
    const { x, y } = outside(radius + 6, turn, wide, TEXT)
    return { text, x, y, box: boxAround(x, y, wide, TEXT), turn }
  }
  const inside = (turn: number) => (turn - from.value + 1) % 1 < swept.value - 0.02 && (turn - from.value + 1) % 1 > 0.02
  const turn = round.value || inside(0.5) ? 0.5 : inside(0) ? 0 : from.value + swept.value / 2
  const { x, y } = onCircle(0, 0, Math.min(radius - 10, radiusIn(radius, goal.value)), turn)
  return { text, x, y, box: boxAround(x, y, wide, TEXT), turn }
}

const layout = computed(() => {
  const boxesAt = (radius: number): Box[] => {
    const arc = arcIn(radius)
    const mark = goalAt(radius, arc)
    const beyond = showValues.value && !isRings.value
      ? totals.value.map((_, i) => {
          const { x, y } = onCircle(0, 0, valueAt(radius, i, reachOf(turnOf(i), valueWidth.value, TEXT)), turnOf(i))
          return boxAround(x, y, valueWidth.value, TEXT)
        })
      : []
    return [...(isRings.value ? [...ringNames(radius), ...ringScale(radius, arc)] : [...namesAround(radius), ...scaleAround(radius)]).map(text => text.box), ...beyond, ...(mark ? [mark.box] : [])]
  }
  const { cx, cy, radius } = fitCircle(width.value, props.height, from.value, swept.value, boxesAt)
  const arc = arcIn(radius)
  return { cx, cy, radius, arc, inner: holeOf(radius), names: isRings.value ? [] : namesAround(radius), ringNames: isRings.value ? ringNames(radius) : [], ticks: isRings.value ? ringScale(radius, arc) : scaleAround(radius), goal: goalAt(radius, arc) }
})

// --- The marks ----------------------------------------------------------------------
const HEAD = 3
// The scale and the number of moments, then one number for the comparison and two per value.
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, Math.max(1, count.value),
  ...spans.value.flatMap((row, i) => [before.value[i] ?? Number.NaN, ...row.flatMap(span => [span.from, span.to])]),
])
const perRow = computed(() => 1 + props.series.length * 2)
const drawnCount = computed(() => smooth.value[2]!)
const place = (i: number) => turnOf(i, drawnCount.value)
const toRadius = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [layout.value.inner, layout.value.radius]))
const toArc = computed(() => linear([smooth.value[0]!, smooth.value[1]!], [from.value, from.value + layout.value.arc]))

/** The hand of the entrance: how far around it is, 0 to 1. */
const hand = computed(() => progress.value >= 1 ? 1 : (progress.value - Math.sin(progress.value * Math.PI * 2) * 0.09) * (1 + LAG))
const grown = (i: number) => progress.value >= 1 ? 1 : easeOut((hand.value - i / Math.max(1, count.value)) / LAG)
/** Where the first slice begins. */
const edge = computed(() => begin.value - (round.value && !isLine.value ? 0.5 * swept.value / Math.max(1, count.value) : 0))
const lanes = computed(() => stacked.value ? 1 : Math.max(1, props.series.length))

/** A round amount per dot, for stacked dots. */
const dotSize = computed(() => {
  const { inner, radius } = layout.value
  const range = scale.value.max - scale.value.min
  const room = Math.max(inner, radius * 0.3) * Math.PI * 2 * swept.value / Math.max(1, count.value)
  return perDot(range, (radius - inner) / Math.min(13, Math.max(5, room * 0.9)))
})
const largest = computed(() => numbers.value.flat().reduce((most, value) => Number.isFinite(value) ? Math.max(most, Math.abs(value)) : most, 0))
const smoothLargest = useSmooth(() => [largest.value])

function dotsOf(i: number, a: number, b: number, grow: number): string {
  const turn = place(i)
  const [zero, one] = [toRadius.value(0), toRadius.value(dotSize.value) - toRadius.value(0)]
  const room = Math.max(layout.value.inner, layout.value.radius * 0.3) * Math.PI * 2 * swept.value / drawnCount.value
  const start = zero + (toRadius.value(a) - zero) * grow
  const length = (toRadius.value(b) - zero) * grow - (start - zero)
  let path = ''
  for (let k = 0; k * one < Math.abs(length) - 0.05 && k < 400; k++) {
    // The last dot is as large as what is left.
    const part = Math.min(1, Math.abs(length) / one - k)
    const { x, y } = onCircle(0, 0, start + Math.sign(length) * (k + part / 2) * one, turn)
    path += dotPath(x, y, Math.max(0.8, Math.min(one * part * 0.43, room * 0.44)))
  }
  return path
}

const marks = computed(() => {
  if (isLine.value) return []
  const { radius, inner } = layout.value
  const slot = swept.value / drawnCount.value
  const wide = slot * Math.PI * 2 * Math.max(inner, radius * 0.3)
  const alone = count.value === 1 && round.value
  const gap = Math.min(7, wide * 0.24)
  const zero = toRadius.value(0)
  const size = ringSize(radius, drawnCount.value)
  const thick = Math.max(1, size - Math.min(8, Math.max(1.5, size * 0.28)))
  return spans.value.map((row, i) => {
    const grow = grown(i)
    const parts = row.flatMap((span, s) => {
      const at = HEAD + i * perRow.value + 1 + s * 2
      const [low, high] = [smooth.value[at]!, smooth.value[at + 1]!]
      const lane = stacked.value ? 0 : s
      if (!Number.isFinite(high) || !Number.isFinite(low)) return []
      const down = span.to < span.from
      let d = ''
      if (isRings.value) {
        // The hand uncovers them. Between two parts is a little empty space.
        const outer = radius - i * size - (size - thick) / 2 - lane * thick / lanes.value
        const shown = from.value + swept.value * Math.min(1, hand.value)
        const space = span.first ? 0 : Math.min(2 / (outer * Math.PI * 2), Math.abs(toArc.value(high) - toArc.value(low)) / 2) * (down ? -1 : 1)
        const [a, b] = [toArc.value(low) + space, toArc.value(high)]
        const corner = span.last ? Math.min(5, thick / lanes.value / 2) : 0
        d = wedge(0, 0, outer - thick / lanes.value + (lane < lanes.value - 1 ? 1 : 0), outer, Math.min(a, b), Math.min(Math.max(a, b), shown), 0, down ? { outerStart: corner, innerStart: corner } : { outerEnd: corner, innerEnd: corner })
      } else if (sized.value) {
        const room = (radius - inner) / lanes.value
        const far = inner + (lanes.value - s - 0.5) * room
        const most = Math.min(room / 2, far * Math.sin(Math.min(0.25, slot / 2) * Math.PI * 2)) - 1
        const part = smoothLargest.value[0]! > 0 ? Math.sqrt(Math.abs(high) / smoothLargest.value[0]!) : 0
        const { x, y } = onCircle(0, 0, far, place(i))
        d = dotPath(x, y, high === 0 ? 0 : Math.max(1.5, most * part) * grow)
      } else if (props.shape === 'dots') {
        d = dotsOf(i, low, high, grow)
      } else {
        const [a, b] = [zero + (toRadius.value(low) - zero) * grow, zero + (toRadius.value(high) - zero) * grow]
        const space = span.first ? 0 : Math.min(1.5, Math.abs(b - a) / 2) * Math.sign(b - a)
        const corner = span.last ? 4 : 0
        const left = place(i) - slot / 2 + slot * lane / lanes.value
        d = wedge(0, 0, Math.min(a + space, b), Math.max(a + space, b), left, left + slot / lanes.value, alone && lanes.value === 1 ? 0 : lanes.value > 1 ? gap * 0.6 : gap, b < a ? { innerStart: corner, innerEnd: corner } : { outerStart: corner, outerEnd: corner })
      }
      return d ? [{ s, d, hollow: props.shape === 'dots' && down }] : []
    })
    return { i, parts }
  })
})
const tracks = computed(() => {
  if (!isRings.value || !props.grid) return []
  const size = ringSize(layout.value.radius, drawnCount.value)
  const thick = Math.max(1, size - Math.min(8, Math.max(1.5, size * 0.28)))
  return props.data.map((_, i) => wedge(0, 0, layout.value.radius - i * size - (size + thick) / 2, layout.value.radius - i * size - (size - thick) / 2, from.value, from.value + layout.value.arc))
})

const curves = computed(() => {
  if (!isLine.value) return []
  const zero = toRadius.value(0)
  return lines.value.map((line, s) => {
    const points = spans.value.map((_, i) => {
      const at = HEAD + i * perRow.value + 1 + s * 2
      return { turn: place(i), radius: toRadius.value(smooth.value[at + 1]!), base: stacked.value ? toRadius.value(smooth.value[at]!) : zero }
    })
    return {
      ...line, points, d: curvePath(0, 0, points, round.value), area: props.shape === 'area' ? areaPath(0, 0, points, round.value) : undefined,
      paint: props.fill === 'solid' ? (stacked.value ? line.color : `url(#${id}-fade-${s})`) : `url(#${id}-paint-${s})`,
      opacity: props.fill === 'solid' && stacked.value ? 0.5 : 1, dimmed: focused.value !== null && focused.value !== s,
    }
  })
})
const comparison = computed(() => {
  if (!compareKey.value || sized.value) return ''
  const values = props.data.map((_, i) => smooth.value[HEAD + i * perRow.value]!)
  if (!isRings.value) return curvePath(0, 0, values.map((value, i) => ({ turn: place(i), radius: toRadius.value(value) })), round.value)
  const size = ringSize(layout.value.radius, drawnCount.value)
  return values.map((value, i) => Number.isFinite(value) ? rayLine(toArc.value(value), layout.value.radius - (i + 0.95) * size, layout.value.radius - (i + 0.05) * size) : '').join('')
})
/** Lines come out of nothing behind the hand. */
const uncovered = computed(() => progress.value >= 1 ? '' : wedge(0, 0, 0, layout.value.radius + 30, edge.value - 0.002, edge.value - 0.002 + (swept.value + 0.004) * Math.min(1, hand.value)))

// --- Lines and texts around the marks -------------------------------------------------
const rings = computed(() => {
  if (!props.grid) return []
  if (sized.value) return Array.from({ length: lanes.value }, (_, s) => arcLine(layout.value.inner + (s + 0.5) * (layout.value.radius - layout.value.inner) / lanes.value, from.value, swept.value))
  if (isRings.value) return ticks.value.map(tick => rayLine(toArc.value(tick.value), layout.value.inner, layout.value.radius + 3))
  return ticks.value.filter(tick => tick.value !== 0).map(tick => arcLine(Math.max(0, toRadius.value(tick.value)), from.value, swept.value))
})
const zeroLine = computed(() => sized.value || count.value === 0
  ? ''
  : isRings.value ? rayLine(toArc.value(0), Math.max(2, layout.value.inner), layout.value.radius) : arcLine(toRadius.value(0), from.value, swept.value))
const goalLine = computed(() => !layout.value.goal
  ? ''
  : isRings.value ? rayLine(toArc.value(goal.value), layout.value.inner, layout.value.radius + 3) : arcLine(toRadius.value(goal.value), from.value, swept.value))

const valueLabels = computed(() => {
  if (!showValues.value) return []
  const { radius, inner, arc } = layout.value
  const taken = [...layout.value.names, ...layout.value.ringNames, ...layout.value.ticks, ...(layout.value.goal ? [layout.value.goal] : [])].map(text => text.box)
  const all = totals.value.map((value, i) => ({ i, value, text: showShort(value), wide: labelWidth([showShort(value)]) })).filter(one => one.text)
  if (isRings.value) {
    const size = ringSize(radius)
    return size < 10
      ? []
      : all.map(({ i, text, wide }) => {
          const far = radius - (i + 0.5) * size
          const turn = from.value + linear([scale.value.min, scale.value.max], [0, arc])(tops.value[i]!) + Math.atan((6 + wide / 2) / far) / (Math.PI * 2)
          const { x, y } = onCircle(0, 0, far, turn)
          const around = (turn % 1) * 360
          return { i, text, x, y, turned: `rotate(${(around + (around > 90 && around < 270 ? 180 : 0)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})` }
        })
  }
  // The largest first: those are what you look for.
  return all.sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.i - b.i).flatMap(({ i, value, text, wide }) => {
    const turn = turnOf(i)
    const reach = reachOf(turn, wide, TEXT)
    const far = valueAt(radius, i, reach)
    if (value < 0 && !sized.value && far - reach < inner) return []
    // As wide as its own slice, or it would cover the next bar.
    if (!isLine.value && reachOf(turn + 0.25, wide, TEXT) > far * Math.sin(Math.min(0.25, swept.value / count.value / 2) * Math.PI * 2) * 1.15) return []
    const { x, y } = onCircle(0, 0, far, turn)
    const box = boxAround(x, y, wide, TEXT)
    if (taken.some(other => touches(box, other))) return []
    taken.push(box)
    return [{ i, text, x, y, turned: undefined }]
  })
})

// --- Pointing at it ---------------------------------------------------------------------
function locate(x: number, y: number): number | null {
  if (count.value === 0) return null
  const [dx, dy] = [x - layout.value.cx, y - layout.value.cy]
  const distance = Math.hypot(dx, dy)
  const { radius, inner } = layout.value
  // In the very middle every moment is equally near.
  if (distance < 8) return active.value
  if (distance > radius + 40) return null
  const turn = Math.atan2(dy, dx) / (Math.PI * 2) + 1.25
  if (isRings.value) {
    if (distance < inner - 8 || distance > radius + 12 || (turn - from.value + 1) % 1 > swept.value + 0.25) return null
    return Math.min(count.value - 1, Math.max(0, Math.floor((radius - distance) / ringSize(radius))))
  }
  const slot = swept.value / count.value
  const start = begin.value - (round.value ? slot / 2 : 0)
  const along = ((turn - start) % 1 + 1) % 1
  if (along <= swept.value) return Math.min(count.value - 1, Math.floor(along / slot))
  // Just beside a half circle still counts.
  const beside = Math.min(along - swept.value, 1 - along)
  return beside * Math.PI * 2 * distance > 14 ? null : along - swept.value < 1 - along ? count.value - 1 : 0
}

const rowsOf = (i: number) => [
  ...lines.value.map((line, s) => ({ label: line.label, color: line.color, value: show(numbers.value[i]![s]!) })),
  ...(compareKey.value ? [{ label: props.compareLabel, color: '#8a8a8a', value: show(before.value[i]!) }] : []),
]
/** Room for text in the middle. Part of a circle has it between its two ends. */
const middle = computed(() => {
  const { inner } = layout.value
  if (swept.value > 0.51) return { x: 0, y: 0, room: inner * 1.6, tall: inner }
  const { x, y } = onCircle(0, 0, inner * (swept.value < 0.3 ? 0.56 : 0.44), from.value + swept.value / 2)
  // A half circle on its side has less room beside its middle than above it.
  return { x, y, room: swept.value < 0.3 ? inner * 0.8 : inner * 1.35 - Math.abs(x) * 0.8, tall: inner * 0.72 }
})
const centerText = computed(() => {
  const i = pointed.value ?? (props.center === '' && nowAt.value >= 0 ? nowAt.value : null)
  const resting = pointed.value === null
  if (i === null) return { text: props.center, caption: props.caption }
  // Several values side by side are in the tooltip. Then the middle has only the name.
  return single.value ? { text: show(totals.value[i]!), caption: (resting && props.caption) || names.value[i]! } : { text: names.value[i]!, caption: resting ? props.caption : '' }
})
const centerSize = computed(() => {
  const { room, tall } = middle.value
  return Math.min(44, tall * 0.62, room / Math.max(1, centerText.value.text.length * 0.6))
})
const captionText = computed(() => short(centerText.value.caption, Math.floor(middle.value.room / 7.8)))
const captionFits = computed(() => captionText.value.length > 3 || captionText.value === centerText.value.caption)
/** Does the middle say everything there is to say? Then no tooltip is needed. */
const told = computed(() => single.value && props.series.length === 1 && !compareKey.value && centerSize.value >= 12 && captionFits.value && captionText.value === centerText.value.caption)

const tip = computed(() => {
  const i = pointed.value
  if (i === null) return null
  const { cx, cy, radius, inner } = layout.value
  const rows = rowsOf(i)
  const title = names.value[i]!
  const wide = 30 + Math.max(labelWidth([title], 13), ...rows.map(row => 20 + labelWidth([`${row.value} ${row.label}`], 13)))
  // Rings point to the end of their arc.
  const turn = isRings.value ? toArc.value(tops.value[i]!) : turnOf(i)
  const out = onCircle(cx, cy, radius + 26, turn)
  // The frame opens the tooltip towards the middle. With enough room it goes to the outside.
  const x = out.x >= cx ? out.x + wide + 28 : out.x - wide - 28
  if (x >= 0 && x <= width.value) return { x, y: out.y, title, rows, beside: true }
  // Without room it covers the middle, so what you point at stays in sight.
  const near = onCircle(cx, cy, isRings.value ? radius - (i + 0.5) * ringSize(radius) : inner * 0.9, turn)
  return { ...near, title, rows, beside: false }
})
/** The tooltip would lie on top of the text. */
const covered = computed(() => tip.value !== null && !told.value && !tip.value.beside)
const table = computed(() => ({
  columns: [props.x, ...lines.value.map(line => line.label), ...(compareKey.value ? [props.compareLabel] : [])],
  rows: numbers.value.map((row, i) => [names.value[i]!, ...row.map(show), ...(compareKey.value ? [show(before.value[i]!)] : [])]),
}))
const legendItems = computed(() => {
  if (!props.legend || (lines.value.length < 2 && !compareKey.value)) return []
  const all = lines.value.map(line => ({ label: line.label, color: line.color, shape: props.shape === 'line' ? 'line' as const : 'block' as const }))
  return compareKey.value ? [...all, { label: props.compareLabel, color: 'color-mix(in srgb, currentcolor 55%, transparent)', shape: 'line' as const }] : all
})
const paintOf = (s: number) => props.fill === 'solid' ? lines.value[s]!.color : `url(#${id}-paint-${s})`
const isDimmed = (i: number) => pointed.value !== null && pointed.value !== i
const isQuiet = (s: number) => focused.value !== null && focused.value !== s
const fades = computed(() => {
  const { radius } = layout.value
  const zero = Math.min(1, Math.max(0, toRadius.value(0) / radius))
  return { radius, zero }
})
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
    class="remco-radial-chart" :label :height :table :tip :hide-tip="told" :locate :count :duration :start :loading placeholder="circle" :legend="legendItems"
  >
    <defs>
      <template v-for="(line, s) in lines" :key="line.key">
        <ChartFill v-if="fill !== 'solid'" :id="`${id}-paint-${s}`" :kind="fill" :color="line.color" :top="-layout.radius" :bottom="layout.radius" :from="0.6" :to="0.6" />
        <radialGradient v-else-if="shape === 'area'" :id="`${id}-fade-${s}`" gradientUnits="userSpaceOnUse" cx="0" cy="0" :r="fades.radius">
          <stop offset="0" :stop-color="line.color" stop-opacity="0.6" />
          <stop :offset="fades.zero" :stop-color="line.color" stop-opacity="0.08" />
          <stop offset="1" :stop-color="line.color" stop-opacity="0.6" />
        </radialGradient>
      </template>
      <linearGradient v-if="gridLines === 'faded'" :id="`${id}-sides`" gradientUnits="userSpaceOnUse" :x1="-layout.radius" :x2="layout.radius" y1="0" y2="0">
        <stop offset="0.04" stop-color="#fff" stop-opacity="0" />
        <stop offset="0.34" stop-color="#fff" />
        <stop offset="0.66" stop-color="#fff" />
        <stop offset="0.96" stop-color="#fff" stop-opacity="0" />
      </linearGradient>
      <mask v-if="gridLines === 'faded'" :id="`${id}-mask`" maskUnits="userSpaceOnUse" :x="-layout.radius - 9" :y="-layout.radius - 9" :width="layout.radius * 2 + 18" :height="layout.radius * 2 + 18">
        <rect :x="-layout.radius - 9" :y="-layout.radius - 9" :width="layout.radius * 2 + 18" :height="layout.radius * 2 + 18" :fill="`url(#${id}-sides)`" />
      </mask>
      <clipPath v-if="uncovered" :id="`${id}-hand`"><path :d="uncovered" /></clipPath>
    </defs>
    <g class="round" :transform="`translate(${layout.cx.toFixed(2)} ${layout.cy.toFixed(2)})`">
      <path v-for="(track, i) in tracks" :key="`track-${i}`" class="track" :class="{ 'is-dimmed': isDimmed(i) }" :d="track" />
      <g :mask="gridLines === 'faded' ? `url(#${id}-mask)` : undefined">
        <path v-for="(ring, i) in rings" :key="i" class="ring" :class="{ 'is-dashed': gridLines === 'dashed' }" :d="ring" />
      </g>
      <path v-if="count === 0" class="ring" :d="arcLine(layout.radius, from, swept)" />
      <path v-if="zeroLine" class="zero" :d="zeroLine" />
      <path v-for="place in hourPlaces" :key="`hour-${place.hour}`" class="hour" :class="{ 'is-large': place.hour % 3 === 0 }" :d="rayLine(place.turn, layout.radius + 3, layout.radius + (place.hour % 3 === 0 ? 8 : 6))" />
      <path v-if="nowAt >= 0 && !isRings" class="now-line" :d="rayLine(turnOf(nowAt), layout.inner, layout.radius + 3)" />

      <g v-for="slice in marks" :key="slice.i" class="slice" :class="{ 'is-dimmed': isDimmed(slice.i) }">
        <path
          v-for="part in slice.parts" :key="part.s" class="mark" :class="{ 'is-dimmed': isQuiet(part.s), 'is-hollow': part.hollow }"
          :d="part.d" :fill="part.hollow ? 'none' : paintOf(part.s)" :stroke="part.hollow ? lines[part.s]!.color : undefined"
        />
      </g>
      <g :clip-path="uncovered ? `url(#${id}-hand)` : undefined">
        <g class="lines" :class="{ 'is-dimmed': pointed !== null }">
          <g v-for="curve in curves" :key="curve.key" class="slice" :class="{ 'is-dimmed': curve.dimmed }">
            <path v-if="curve.area" class="area" :d="curve.area" :fill="curve.paint" :fill-opacity="curve.opacity" fill-rule="evenodd" />
            <path class="mark line" :d="curve.d" :stroke="curve.color" />
          </g>
        </g>
        <path v-if="comparison" class="compare" :class="{ 'is-ring': isRings }" :d="comparison" />
      </g>
      <RadialHover
        v-if="isLine" :turn="pointed === null ? null : turnOf(pointed)" :wide="Math.max(0.06, swept / Math.max(1, count))"
        :inner="layout.inner" :outer="layout.radius" :round :lines="curves"
      />

      <circle v-if="nowAt >= 0 && !isRings" class="now" :cx="onCircle(0, 0, layout.inner, turnOf(nowAt)).x" :cy="onCircle(0, 0, layout.inner, turnOf(nowAt)).y" r="5" />
      <path v-if="progress < 1 && progress > 0" class="hand" :d="rayLine(edge + swept * Math.min(1, hand), layout.inner, layout.radius)" :opacity="Math.min(1, progress * 8, Math.max(0, (1 - hand) * 8))" />
      <g v-if="layout.goal" class="target">
        <path :d="goalLine" />
        <text :x="layout.goal.x" :y="layout.goal.y" dy="0.35em">{{ layout.goal.text }}</text>
      </g>
      <text v-for="tick in layout.ticks" :key="`tick-${tick.value}`" class="tick" :x="tick.x" :y="tick.y" dy="0.35em">{{ tick.text }}</text>
      <text
        v-for="value in valueLabels" :key="`value-${value.i}`" class="value" :class="{ 'is-dimmed': isDimmed(value.i) }"
        :x="value.x" :y="value.y" dy="0.35em" :transform="value.turned" :opacity="grown(value.i)"
      >{{ value.text }}</text>
      <text
        v-for="name in layout.names" :key="`name-${name.i}`" class="name" :class="{ 'is-active': !dial && (pointed ?? nowAt) === name.i }"
        :x="name.x" :y="name.y" dy="0.35em"
      >{{ name.text }}</text>
      <text
        v-for="name in layout.ringNames" :key="`name-${name.i}`" class="name" :class="{ 'is-active': (pointed ?? nowAt) === name.i }"
        :x="name.x" :y="name.y" dy="0.35em" :transform="name.turned" :style="{ textAnchor: name.anchor as 'start' | 'end' }"
      >{{ name.text }}</text>
      <g class="middle" :class="{ 'is-covered': covered }">
        <text v-if="centerText.text && centerSize >= 12" class="center" :x="middle.x" :y="middle.y - (centerText.caption && captionFits ? 8 : 0)" dy="0.35em" :style="{ fontSize: `${centerSize.toFixed(1)}px` }">{{ centerText.text }}</text>
        <text v-if="centerText.caption && captionFits && middle.room > 36" class="caption" :x="middle.x" :y="middle.y + (centerSize >= 12 && centerText.text ? centerSize / 2 + 8 : 0)" dy="0.35em">{{ captionText }}</text>
      </g>
    </g>
  </ChartFrame>
</template>

<style scoped>
.ring,
.zero,
.hour,
.now-line,
.target path,
.line,
.compare,
.hand {
  fill: none;
}

.ring {
  stroke: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
}

.ring.is-dashed {
  stroke-dasharray: 3 4;
}

.track {
  fill: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
  opacity: 0.6;
}

.zero {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  stroke-width: 1.5;
}

.hour {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
}

.hour.is-large {
  stroke: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
}

.slice,
.mark,
.lines,
.track,
.value,
.middle {
  transition: opacity 0.35s ease;
}

.slice.is-dimmed,
.mark.is-dimmed,
.lines.is-dimmed,
.value.is-dimmed {
  opacity: 0.28;
}

.track.is-dimmed {
  opacity: 0.35;
}

.mark.is-hollow {
  stroke-width: 1.5;
}

.line {
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.compare {
  stroke: color-mix(in srgb, currentcolor 55%, transparent);
  stroke-width: 1.5;
  stroke-dasharray: 2 4;
  stroke-linecap: round;
}

.compare.is-ring {
  stroke: var(--remco-chart-ink, currentcolor);
  stroke-width: 2;
  stroke-dasharray: none;
}

.now-line {
  stroke: currentcolor;
  stroke-width: 1.5;
}

.now {
  fill: currentcolor;
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
}

.hand {
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-linecap: round;
}

.target path {
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-dasharray: 5 4;
}

text {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-anchor: middle;
}

.name {
  transition: fill 0.3s ease;
}

.name.is-active {
  fill: var(--remco-chart-ink, currentcolor);
  font-weight: 600;
}

/* An edge in the background colour keeps these readable on top of the marks. */
.tick,
.value,
.target text {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 3;
  stroke-linejoin: round;
  paint-order: stroke;
}

.tick {
  font-size: 11px;
}

.value,
.target text {
  fill: var(--remco-chart-ink, currentcolor);
  font-weight: 600;
}

.target text {
  stroke-width: 6;
}

.center {
  fill: var(--remco-chart-ink, currentcolor);
  font-weight: 500;
  letter-spacing: -0.02em;
}

.caption {
  font-size: 13px;
}

.middle.is-covered {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .slice,
  .mark,
  .lines,
  .track,
  .value,
  .middle,
  .name {
    transition: none;
  }
}
</style>
