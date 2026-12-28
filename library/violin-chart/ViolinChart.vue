<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import ChartAxes from '../_shared/ChartAxes.vue'
import ChartBehind from '../_shared/ChartBehind.vue'
import ChartFill from '../_shared/ChartFill.vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { enter, formatCompact, formatNumber, labelWidth, linear, niceScale, pickLabels } from '../_shared/chart'
import type { ChartGridLines } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import type { ChartBackground, ChartBand } from '../_shared/chartExtras'
import { useSmooth } from '../_shared/useSmooth'
import ViolinHover from './ViolinHover.vue'
import { clean, STEPS, summarise, thin, violinPath, widest, widthAt, wrapName } from './violins'

const props = withDefaults(defineProps<{
  /** One object per group, with a list of numbers per series, such as { room: 'North', seconds: [12, 31, 18] }. */
  data: Array<Record<string, unknown>>
  /** The key with the name of each group. */
  x: string
  series: Array<{ key: string, label?: string, color?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  direction?: 'vertical' | 'horizontal'
  /** both mirrors the shape, start (left or top) and end keep half of it, split puts two series back to back. */
  side?: 'both' | 'start' | 'end' | 'split'
  /** How far one value spreads out, in the units of the data. 0 is automatic. */
  bandwidth?: number
  /** Stops the shape at the lowest and highest value, instead of letting it taper off. */
  cut?: boolean
  inside?: 'box' | 'quartiles' | 'median' | 'none'
  /** The values themselves: scattered dots, or a thin line for each. */
  points?: 'none' | 'spread' | 'strip'
  /** Every violin equally wide, or wider with more values. */
  widths?: 'equal' | 'count'
  thickness?: number
  outline?: boolean
  fill?: 'solid' | 'pattern' | 'dither'
  bands?: ChartBand[]
  background?: ChartBackground
  grid?: boolean
  gridLines?: ChartGridLines
  loading?: boolean
  legend?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), {
  height: 320, direction: 'vertical', side: 'both', bandwidth: 0, cut: false, inside: 'box', points: 'none', widths: 'equal', thickness: 140, outline: false, fill: 'solid',
  bands: () => [], background: 'none', grid: true, gridLines: 'solid', loading: false, legend: true, duration: 1.6, start: 85, format: undefined,
})

const LINE = 15 // the height of a line of text
const MOST_POINTS = 400 // per violin
const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
/** The place of the pointer along the scale, in pixels. Null with the keyboard: then the line is at the median. */
const pointed = ref<number | null>(null)
const id = useId()

const horizontal = computed(() => props.direction === 'horizontal')
const names = computed(() => props.data.map(row => String(row[props.x] ?? '')))
const kinds = computed(() => props.series.map((one, s) => ({ ...one, label: one.label ?? one.key, color: chartColor(s, one.color) })))
const count = computed(() => props.data.length)

// --- The numbers ---------------------------------------------------------------
const lists = computed(() => props.data.flatMap(row => props.series.map(({ key }) => clean(row[key]))))
const span = computed(() => {
  const [low, high] = [Math.min(...lists.value.flatMap(list => list.slice(0, 1))), Math.max(...lists.value.flatMap(list => list.slice(-1)))]
  return high > low ? high - low : 0
})
const violins = computed(() => lists.value.map((list, at) => ({
  key: at, i: Math.floor(at / props.series.length), s: at % props.series.length,
  shape: summarise(list, { bandwidth: props.bandwidth, cut: props.cut, span: span.value }),
})))
const biggest = computed(() => Math.max(1, ...lists.value.map(list => list.length)))
const scale = computed(() => {
  const shapes = violins.value.flatMap(({ shape }) => shape ?? [])
  return niceScale(Math.min(...shapes.map(shape => shape.positions[0]!)), Math.max(...shapes.map(shape => shape.positions.at(-1)!)))
})

/** Which lane of its group a series has, and which half of a violin it is. */
const places = computed(() => props.series.map((_, s) => {
  if (props.side !== 'split') return { lane: s, half: props.side }
  const alone = s % 2 === 0 && s === props.series.length - 1
  return { lane: Math.floor(s / 2), half: alone ? 'both' as const : s % 2 === 0 ? 'start' as const : 'end' as const }
}))
const lanes = computed(() => Math.max(1, (places.value.at(-1)?.lane ?? 0) + 1))

// --- The plot and the names ----------------------------------------------------
// All from the final numbers, so nothing shakes during a glide.
const tickWidth = computed(() => labelWidth(scale.value.ticks.map(formatCompact)))
const layout = computed(() => {
  const groups = Math.max(1, count.value)
  if (horizontal.value) {
    const [top, bottom] = [4, props.height - 34]
    const band = (bottom - top) / groups
    const most = Math.min(3, Math.max(1, Math.floor(band / LINE)))
    const labels = pickLabels(count.value, bottom - top, LINE).map(i => ({ i, lines: wrapName(names.value[i]!, width.value * 0.34, most) }))
    return { left: Math.max(widest(labels.flatMap(label => label.lines)) + 16, tickWidth.value / 2), right: width.value - Math.max(4, tickWidth.value / 2), top, bottom, band, labels, namesAt: 0 }
  }
  const [left, right] = [Math.min(tickWidth.value + 14, width.value * 0.4), width.value - 4]
  const band = (right - left) / groups
  let labels = names.value.map((name, i) => ({ i, lines: wrapName(name, band - 4, 3) }))
  if (labels.some(({ i, lines }) => lines.join(' ') !== names.value[i]!.trim().split(/\s+/).join(' '))) {
    // Too narrow for every name: show some of them, each on one line.
    const short = names.value.map(name => wrapName(name, 110, 1))
    labels = pickLabels(count.value, right - left, widest(short.flat()) + 14).map(i => ({ i, lines: short[i]! }))
  }
  const rows = labels.reduce((most, label) => Math.max(most, label.lines.length), 1)
  return { left, right, top: 10, bottom: props.height - 34 - (rows - 1) * LINE, band, labels, namesAt: props.height - 12 - (rows - 1) * LINE }
})
const across = computed(() => horizontal.value ? { from: layout.value.top, to: layout.value.bottom } : { from: layout.value.left, to: layout.value.right })

// --- New data glides -------------------------------------------------------------
const HEAD = 4
const EACH = 8 + STEPS * 2
const EMPTY = Array.from({ length: EACH }, () => Number.NaN)
const smooth = useSmooth(() => [
  scale.value.min, scale.value.max, Math.max(1, count.value), lanes.value,
  ...violins.value.flatMap(({ s, shape }) => {
    if (!shape) return EMPTY
    // The whiskers of the box end at the last value within one and a half times its length.
    const reach = (shape.upper - shape.lower) * 1.5
    const whiskers = [shape.sorted.find(value => value >= shape.lower - reach)!, shape.sorted.findLast(value => value <= shape.upper + reach)!]
    return [places.value[s]!.lane, props.widths === 'count' ? shape.count / biggest.value : 1, shape.lower, shape.median, shape.upper, ...whiskers, 0, ...shape.positions, ...shape.widths]
  }),
])
// First the first value of every violin, then the second of every violin: more values never move the others.
const dots = computed(() => props.points === 'none' ? [] : lists.value.map(list => thin(list, MOST_POINTS)))
const smoothDots = useSmooth(() => Array.from({ length: Math.max(0, ...dots.value.map(list => list.length)) }, (_, k) => dots.value.map(list => list[k] ?? Number.NaN)).flat())

const toValue = computed(() => {
  const { left, right, top, bottom } = layout.value
  return linear([smooth.value[0]!, smooth.value[1]!], horizontal.value ? [left, right] : [bottom, top])
})
const groups = computed(() => {
  const band = (across.value.to - across.value.from) / smooth.value[2]!
  const many = smooth.value[3]!
  const room = band * 0.86
  const gap = Math.min(14, room * 0.06)
  const thickness = Math.max(1, Math.min(props.thickness, (room - gap * (many - 1)) / many))
  return { band, gap, thickness, size: thickness * many + gap * (many - 1) }
})
const gliding = computed(() => smooth.value[2] !== Math.max(1, count.value))
const centre = (i: number) => across.value.from + (i + 0.5) * groups.value.band
const laneStart = (i: number, lane: number) => centre(i) - groups.value.size / 2 + lane * (groups.value.thickness + groups.value.gap)

/** How the parts share a lane: half a violin has its box and its values beside it, not inside. */
const parts = computed(() => {
  const lane = groups.value.thickness
  const beside = props.side === 'start' || props.side === 'end'
  const box = Math.max(2, Math.min(beside ? 12 : 9, lane * 0.13))
  const gap = Math.min(8, lane * 0.08)
  const boxRoom = beside && props.inside === 'box' ? gap + box : 0
  const rain = beside && props.points !== 'none' ? Math.min(34, lane * 0.28) : 0
  return { beside, box, gap, boxRoom, rain, shape: lane - boxRoom - (rain ? rain + gap : 0) }
})

// --- The marks --------------------------------------------------------------------
const between = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)))
const at = (along: number, over: number) => horizontal.value ? `${along.toFixed(2)},${over.toFixed(2)}` : `${over.toFixed(2)},${along.toFixed(2)}`
const line = (along: number, from: number, to: number) => `M${at(along, from)}L${at(along, to)}`

const marks = computed(() => violins.value.map(({ key, i, s, shape }) => {
  const numbers = smooth.value.slice(HEAD + key * EACH, HEAD + (key + 1) * EACH)
  const { half } = places.value[s]!
  const from = laneStart(i, numbers[0] || 0)
  const { thickness } = groups.value
  const { beside, box, gap, boxRoom, shape: room } = parts.value
  const mark = { key, i, s, from, to: from + thickness, shape: '', box: '', whisker: '', median: '', quartiles: [] as string[], points: '', shown: 0 }
  if (!shape || !Number.isFinite(numbers[3])) return mark

  // First the centre line grows from the median, then the violin swells open from it.
  const grown = progress.value >= 1 ? 1 : enter(progress.value, i, count.value, 0.6)
  if (grown <= 0) return mark
  const long = 1 - (1 - between(grown, 0, 0.5)) ** 2
  const swell = between(grown, 0.15, 1) ** 2
  mark.shown = between(grown, 0.75, 1)
  const [, weight, lower, median, upper, low, high] = numbers as [number, number, number, number, number, number, number]
  const positions = numbers.slice(8, 8 + STEPS)
  const widths = numbers.slice(8 + STEPS)

  // The centre line, and how far the shape reaches on both sides of it.
  const split = props.side === 'split' && half !== 'both'
  const base = split ? from + thickness / 2 + (half === 'start' ? -1.5 : 1.5) : half === 'start' ? from + room : half === 'end' ? from + thickness - room : from + thickness / 2
  const reach = (half === 'both' ? thickness / 2 : split ? thickness / 2 - 1.5 : room) * weight
  const before = half === 'end' ? 0 : reach
  const after = half === 'start' ? 0 : reach
  mark.shape = violinPath({
    along: positions.map(position => toValue.value(median + (position - median) * long)), widths: widths.map(wide => wide * swell),
    centre: base, before, after, horizontal: horizontal.value,
  })

  const away = half === 'start' ? 1 : -1 // where the box and the values of half a violin go
  if (props.inside === 'box') {
    const middle = beside ? base + away * (gap + box / 2) : split ? base - away * (box / 2 + 3) : base
    const [a, b] = [toValue.value(lower), toValue.value(upper)]
    const [x, y, wide, tall] = horizontal.value ? [a, middle - box / 2, b - a, box] : [middle - box / 2, b, box, a - b]
    const round = Math.min(3, wide / 2, tall / 2)
    mark.box = `M${x + round},${y}h${wide - 2 * round}q${round},0 ${round},${round}v${tall - 2 * round}q0,${round} ${-round},${round}h${2 * round - wide}q${-round},0 ${-round},${-round}v${2 * round - tall}q0,${-round} ${round},${-round}z`
    mark.whisker = `M${at(toValue.value(low), middle)}L${at(a, middle)}M${at(b, middle)}L${at(toValue.value(high), middle)}`
    mark.median = line(toValue.value(median), middle - box / 2 - 1.5, middle + box / 2 + 1.5)
  } else if (props.inside !== 'none') {
    const over = (value: number) => {
      const wide = widthAt(value, positions, widths)
      return line(toValue.value(value), base - before * wide, base + after * wide)
    }
    mark.median = over(median)
    if (props.inside === 'quartiles') mark.quartiles = [over(lower), over(upper)]
  }

  const amount = dots.value[key]?.length ?? 0
  for (let k = 0; k < amount; k++) {
    const value = smoothDots.value[k * violins.value.length + key]!
    if (!Number.isFinite(value)) continue
    const along = toValue.value(value)
    // Every next dot is the golden ratio further: scattered, the same on every visit, and never in a clump.
    const part = props.points === 'strip' ? 1 : ((k + 1) * 0.618034) % 1
    if (beside) {
      const near = base + away * (boxRoom + gap)
      const far = near + away * (props.points === 'strip' ? Math.min(12, parts.value.rain) : parts.value.rain * part)
      mark.points += props.points === 'strip' ? line(along, near, far) : `M${at(along, far)}h0`
    } else {
      const wide = widthAt(value, positions, widths) * (props.points === 'strip' ? 1 : 0.88)
      const [start, end] = [base - before * wide, base + after * wide]
      mark.points += props.points === 'strip' ? line(along, start, end) : `M${at(along, start + (end - start) * part)}h0`
    }
  }
  return mark
}))

const nameLabels = computed(() => {
  const { left, labels, namesAt } = layout.value
  let free = Number.NEGATIVE_INFINITY
  return labels.flatMap(({ i, lines }) => {
    const middle = centre(i)
    if (middle > across.value.to) return []
    if (horizontal.value) return lines.map((text, l) => ({ key: `${i}-${l}`, text, x: left - 16, y: middle + (l - (lines.length - 1) / 2) * LINE }))
    // Names at the sides move inwards, so they are never cut off.
    const half = widest(lines) / 2
    const x = Math.max(half, Math.min(width.value - half, middle))
    if (x - half < free) return []
    free = x + half + 2
    return lines.map((text, l) => ({ key: `${i}-${l}`, text, x, y: namesAt + l * LINE }))
  })
})
const ticks = computed(() => {
  const all = scale.value.ticks
  const { left, right, top, bottom } = layout.value
  // Labels below the plot need room beside each other.
  const step = horizontal.value ? Math.max(1, Math.ceil((tickWidth.value + 8) / ((right - left) / Math.max(1, all.length - 1)))) : 1
  return all.filter((_, i) => i % step === 0).map(value => ({ at: toValue.value(value), label: formatCompact(value) }))
    // During a glide the new scale starts outside the plot. Don't draw over the names.
    .filter(tick => horizontal.value ? tick.at > left - 1 && tick.at < right + 1 : tick.at > top - 1 && tick.at < bottom + 1)
})

// --- Pointing ----------------------------------------------------------------------
/** Only as many decimals as you can see in the chart. */
function show(value: number): string {
  const decimals = Math.max(0, Math.min(12, Math.ceil(-Math.log10((scale.value.max - scale.value.min) / 1000))))
  return (props.format ?? formatNumber)(Number(value.toFixed(decimals)))
}
function locate(x: number, y: number): number | null {
  if (count.value === 0 || props.series.length === 0) return null
  const [along, over] = horizontal.value ? [x, y] : [y, x]
  pointed.value = along
  const i = Math.max(0, Math.min(count.value - 1, Math.floor((over - across.value.from) / groups.value.band)))
  const { thickness, gap } = groups.value
  const lane = Math.max(0, Math.min(lanes.value - 1, Math.floor((over - laneStart(i, 0) + gap / 2) / (thickness + gap))))
  const inLane = places.value.flatMap((place, s) => place.lane === lane ? [s] : [])
  const second = inLane.length > 1 && over > laneStart(i, lane) + thickness / 2
  return i * props.series.length + inLane[second ? 1 : 0]!
}
const nameOf = (i: number, s: number) => props.series.length > 1 ? `${names.value[i]} · ${kinds.value[s]!.label}` : names.value[i]!
const hover = computed(() => {
  const violin = active.value === null ? undefined : violins.value[active.value]
  if (!violin) return null
  const mark = marks.value[violin.key]!
  if (!violin.shape) return { ...violin, mark, along: null }
  // Never beyond the violin, where there is nothing to read.
  const [a, b] = [toValue.value(violin.shape.positions[0]!), toValue.value(violin.shape.positions.at(-1)!)]
  return { ...violin, mark, along: Math.max(Math.min(a, b), Math.min(Math.max(a, b), pointed.value ?? toValue.value(violin.shape.median))) }
})
/** The y with which a tooltip of about this height stands below a part, or above it in the lower half of the chart. */
function clearOf(from: number, to: number, about: number): number {
  const middle = (from + to) / 2
  if (about >= props.height * 0.7) return middle
  const top = middle > props.height / 2 ? from - 6 - about : to + 6
  return Math.max(0, Math.min(props.height, top / (1 - about / props.height)))
}
const tip = computed(() => {
  if (!hover.value) return null
  const { i, s, shape, along, mark } = hover.value
  const whole = (value: number) => show(value).replaceAll(' ', '\u00A0') // never the unit on a line of its own
  const rows = shape
    ? [
        { value: whole(shape.upper), label: 'Upper quartile' },
        { value: whole(shape.median), label: 'Median' },
        { value: whole(shape.lower), label: 'Lower quartile' },
        { value: formatNumber(shape.count), label: 'Values' },
      ]
    : [{ value: 'No values' }]
  const middle = (mark.from + mark.to) / 2
  const about = 46 + rows.length * 19
  if (horizontal.value) {
    // On a phone it may stand beside the line instead of at it, so its words keep their room.
    const x = along ?? width.value / 2
    return { x: x > width.value / 2 ? Math.max(x, Math.min(width.value, 190)) : Math.min(x, Math.max(0, width.value - 190)), y: clearOf(mark.from, mark.to, about), title: nameOf(i, s), rows }
  }
  // Beside the violin. The tooltip opens towards the middle of the chart.
  const x = middle > width.value / 2 ? Math.max(width.value / 2 + 0.1, mark.from) : Math.min(width.value / 2, mark.to)
  // On a phone it can reach the scale. Then it leaves the line free, with the value on the scale.
  const reaches = along !== null && x > width.value / 2 && x - 220 < layout.value.left
  const y = reaches ? clearOf(along - 10, along + 10, about) : along ?? props.height / 2
  return { x, y, title: nameOf(i, s), rows }
})
const pointer = computed(() => hover.value && hover.value.along !== null ? { along: hover.value.along, from: hover.value.mark.from - 2, to: hover.value.mark.to + 2 } : null)
const textAt = (along: number) => {
  const { left, right, top, bottom } = layout.value
  return show(linear(horizontal.value ? [left, right] : [bottom, top], [smooth.value[0]!, smooth.value[1]!])(along))
}
/** The value at the pointer lies on top of the scale, so the numbers under it make room. */
const covered = computed(() => pointer.value && { x: pointer.value.along, y: 0, title: textAt(pointer.value.along), rows: [] })
const freeTicks = computed(() => ticks.value.map(tick => ({ ...tick, label: pointer.value && Math.abs(tick.at - pointer.value.along) < 19 ? '' : tick.label })))
const isDimmed = (key: number, s: number) => focused.value !== null ? focused.value !== s : active.value !== null && active.value !== key

const table = computed(() => ({
  columns: [props.x, 'Values', 'Lowest', 'Lower quartile', 'Median', 'Upper quartile', 'Highest'],
  rows: violins.value.map(({ i, s, shape }) => [
    nameOf(i, s), shape?.count ?? 0,
    ...(shape ? [shape.low, shape.lower, shape.median, shape.upper, shape.high].map(show) : ['–', '–', '–', '–', '–']),
  ]),
}))

const plot = computed(() => ({ left: layout.value.left, right: layout.value.right, top: layout.value.top, bottom: layout.value.bottom, horizontal: horizontal.value }))
function xOf(name: string | number, side: 'from' | 'to'): number | undefined {
  const i = names.value.indexOf(String(name))
  return i === -1 ? undefined : centre(i) + (side === 'from' ? -0.5 : 0.5) * groups.value.band
}
const paintOf = (s: number) => props.outline ? 'none' : props.fill === 'solid' ? kinds.value[s]!.color : `url(#${id}-${s})`
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active" v-model:focused="focused"
    class="remco-violin-chart" :label :height :table :tip :locate :count="violins.length" :duration :start :loading placeholder="bars"
    :legend="legend && kinds.length > 1 ? kinds.map(kind => ({ label: kind.label, color: kind.color })) : []"
    @keydown="pointed = null"
  >
    <defs>
      <template v-if="fill !== 'solid' && !outline">
        <ChartFill v-for="(kind, s) in kinds" :id="`${id}-${s}`" :key="s" :kind="fill" :color="kind.color" :top="layout.top" :bottom="layout.bottom" :from="0.55" :to="0.55" />
      </template>
      <!-- Groups that slide in when the data gets longer. -->
      <clipPath :id="`${id}-clip`">
        <rect v-if="horizontal" :x="0" :y="layout.top" :width :height="Math.max(0, layout.bottom - layout.top)" />
        <rect v-else :x="layout.left" :y="0" :width="Math.max(0, layout.right - layout.left)" :height />
      </clipPath>
    </defs>
    <ChartBehind v-bind="plot" :background :bands :to-y="toValue" :x-of="xOf" />
    <ChartAxes
      :lines="gridLines"
      :left="layout.left" :right="layout.right" :top="layout.top" :bottom="layout.bottom"
      :x="horizontal ? ticks : []" :y="horizontal ? [] : freeTicks" :tip="horizontal ? covered : null" :width :grid="grid ? (horizontal ? 'x' : 'y') : 'none'"
    />
    <g :clip-path="gliding ? `url(#${id}-clip)` : undefined">
      <g v-for="mark in marks" :key="mark.key" class="mark" :class="{ 'is-dimmed': isDimmed(mark.key, mark.s) }">
        <path class="violin" :class="{ 'is-outline': outline }" :d="mark.shape" :fill="paintOf(mark.s)" :stroke="kinds[mark.s]!.color" />
        <g v-if="mark.shown > 0" :opacity="mark.shown">
          <path v-if="mark.points" class="points" :class="[`is-${points}`, { 'is-inside': !parts.beside && !outline }]" :d="mark.points" :stroke="parts.beside || outline ? kinds[mark.s]!.color : 'currentcolor'" />
          <path v-if="mark.whisker" class="whisker" :d="mark.whisker" />
          <path v-if="mark.box" class="box" :d="mark.box" />
          <path v-for="(quartile, q) in mark.quartiles" :key="q" class="quartile" :d="quartile" />
          <path v-if="mark.median" class="median" :d="mark.median" />
        </g>
      </g>
    </g>
    <text
      v-for="name in nameLabels" :key="name.key" class="name"
      :x="name.x" :y="name.y" dy="0.35em" :text-anchor="horizontal ? 'end' : 'middle'"
    >{{ name.text }}</text>
    <ViolinHover :at="pointer" :horizontal :edge="horizontal ? layout.bottom : layout.left" :width :text-at />
  </ChartFrame>
</template>

<style scoped>
.mark {
  transition: opacity 0.35s ease;
}

.is-dimmed {
  opacity: 0.3;
}

.violin {
  stroke-width: 1.5;
  stroke-linejoin: round;
}

.violin.is-outline {
  stroke-width: 2;
}

.whisker,
.quartile,
.median,
.points {
  fill: none;
  stroke-linecap: round;
}

.whisker,
.quartile,
.median {
  stroke: currentcolor;
}

.whisker {
  stroke-width: 1.25;
  stroke-opacity: 0.8;
}

.box {
  fill: currentcolor;
  fill-opacity: 0.4;
}

.median {
  stroke-width: 2.5;
}

.quartile {
  stroke-width: 1.25;
  stroke-dasharray: 2 4;
}

.points.is-spread {
  stroke-width: 3.5;
  stroke-opacity: 0.75;
}

.points.is-strip {
  stroke-width: 1;
  stroke-opacity: 0.7;
}

.points.is-inside {
  stroke-opacity: 0.45;
}

.name {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
}
</style>
