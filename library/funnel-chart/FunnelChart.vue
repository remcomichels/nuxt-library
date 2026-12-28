<script setup lang="ts">
import { computed, ref } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { formatCompact, formatNumber, labelWidth, pickLabels } from '../_shared/chart'
import { useSmooth } from '../_shared/useSmooth'

const props = withDefaults(defineProps<{
  /** The steps in order. null is a step without a number. */
  data: Array<{ label: string, value: number | null }>
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  /** Horizontal turns vertical by itself when the names no longer fit. */
  direction?: 'horizontal' | 'vertical'
  shape?: 'centered' | 'flat'
  /** How much of a step flows into the next one, in %. */
  flow?: number
  gap?: number
  grid?: boolean
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), { height: 320, direction: 'horizontal', shape: 'centered', flow: 70, gap: 2, grid: true, loading: false, duration: 1.8, start: 85, format: undefined })

const HUE = 'var(--remco-chart-1, #338ced)'
const NAME = 13
const NUMBER = 22
const HEADER = 86
const PAD = 12
const GROW = 16
const TIP = 78 // about how high the tooltip is

const width = ref(640)
const progress = ref(1)
const active = ref<number | null>(null)

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const show = (value: number) => Number.isFinite(value) ? (props.format ?? formatNumber)(value) : '–'
const showShort = (value: number) => !props.format && Math.abs(value) >= 1e6 ? formatCompact(value) : show(value)
function percent(part: number, whole: number): string {
  if (!(whole > 0) || !(part >= 0)) return ''
  const share = part / whole * 100
  return share > 0 && share < 0.1 ? '<0.1%' : `${formatNumber(Math.round(share * 10) / 10)}%`
}
function fit(text: string, space: number, size = NAME): string {
  if (labelWidth([text], size) <= space) return text
  return `${text.slice(0, Math.max(1, Math.floor(space / size / 0.6) - 1)).trimEnd()}…`
}

const values = computed(() => props.data.map(({ value }) => typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN))
const steps = computed(() => props.data.map((step, i) => {
  const value = values.value[i]!
  const before = values.value[i - 1] ?? Number.NaN
  const change = value - before
  const part = percent(Math.abs(change), before)
  const sign = change > 0 ? '+' : change < 0 ? '−' : ''
  return {
    name: String(step.label ?? ''), value, short: showShort(value), share: percent(value, values.value[0]!),
    // Such as −2,390 (−36.1%).
    change: Number.isFinite(change) ? `${sign}${show(Math.abs(change))}${part && ` (${sign}${part})`}` : '',
    loss: !change ? undefined : { value: part ? sign + part : sign + show(Math.abs(change)), label: `${part ? `${show(Math.abs(change))} ` : ''}${change < 0 ? 'lost' : 'more'}` },
    // One hue: from the colour of the first step to that of the last.
    color: `color-mix(in oklab, var(--remco-funnel-chart-to, ${HUE}) ${Math.round(100 * i / Math.max(1, props.data.length - 1))}%, var(--remco-funnel-chart-from, color-mix(in oklab, ${HUE} 80%, #000)))`,
  }
}))

const nameSpace = computed(() => labelWidth(steps.value.map(step => step.name), NAME))
const vertical = computed(() => {
  const needed = Math.max(64, Math.min(220, nameSpace.value), labelWidth(steps.value.map(step => step.short), NUMBER))
  return props.direction === 'vertical' || width.value / Math.max(1, steps.value.length) < needed + PAD * 2
})

// "Along" is the way the people go, "across" is the size of the shape.
const length = computed(() => vertical.value ? props.height : width.value)
const band = computed(() => length.value / Math.max(1, steps.value.length))
const space = computed(() => Math.min(Math.max(0, props.gap), band.value / 3))
const oneLine = computed(() => vertical.value && band.value < 44)
const column = computed(() => {
  if (!vertical.value) return 0
  const numbers = labelWidth(steps.value.map(step => `${step.short} ${step.share}`), NAME + 1) + 10
  return oneLine.value
    ? Math.min(width.value * 0.58, nameSpace.value + numbers + 14)
    : Math.min(width.value * 0.44, Math.max(nameSpace.value, numbers) + 8)
})
const across = computed(() => vertical.value
  ? { from: column.value + PAD, to: Math.max(column.value + PAD, width.value) }
  : { from: HEADER, to: Math.max(HEADER, props.height) })

const smooth = useSmooth(() => [Math.max(0, ...values.value.filter(Number.isFinite)), ...values.value])
const sizes = computed(() => {
  const [max, ...now] = smooth.value
  const room = across.value.to - across.value.from
  return props.data.map((_, i) => {
    const value = now[i] ?? Number.NaN
    // Exactly in proportion. Only what would be thinner than a pixel is one pixel, so you can see it.
    return value > 0 && max! > 0 ? Math.max(1, clamp(value / max!) * room) : Number.isNaN(value) ? value : 0
  })
})
/** Both sides of the shape where it is `size` wide. */
function sides(size: number): [number, number] {
  const { from, to } = across.value
  if (props.shape === 'flat') return vertical.value ? [from, from + size] : [to - size, to]
  return [(from + to - size) / 2, (from + to + size) / 2]
}

// The entrance: a stream with a round front that runs from the first step to the last.
const tongue = computed(() => length.value * 0.45)
const front = computed(() => progress.value >= 1 ? Infinity : (1 - (1 - progress.value) ** 1.7) * (length.value + tongue.value))
const swell = (along: number) => Math.sqrt(1 - (1 - clamp((front.value - along) / tongue.value)) ** 2)

const at = (along: number, side: number) => {
  const [a, b] = [Math.round(along * 100) / 100, Math.round(side * 100) / 100]
  return vertical.value ? `${b},${a}` : `${a},${b}`
}
const paths = computed(() => sizes.value.map((size, i) => {
  const begin = i * band.value + (i > 0 ? space.value / 2 : 0)
  const end = (i + 1) * band.value - (i < sizes.value.length - 1 ? space.value / 2 : 0)
  const next = sizes.value[i + 1] ?? Number.NaN
  const goal = Number.isFinite(next) ? next : size
  if (!Number.isFinite(size) || (size === 0 && goal === 0) || front.value <= begin) return ''
  // First as wide as its own value, then it flows to the width of the next step.
  const bend = end - (end - begin) * clamp(props.flow / 100)
  const third = (end - bend) / 3

  if (front.value >= end + tongue.value) {
    const [a, d] = sides(size)
    const [b, c] = sides(goal)
    if (third === 0) return `M${at(begin, a)}L${at(end, a)}L${at(end, d)}L${at(begin, d)}Z`
    return `M${at(begin, a)}L${at(bend, a)}C${at(bend + third, a)} ${at(end - third, b)} ${at(end, b)}`
      + `L${at(end, c)}C${at(end - third, c)} ${at(bend + third, d)} ${at(bend, d)}L${at(begin, d)}Z`
  }
  // While the front passes: the same curve in short pieces, times how far it has swollen.
  const last = Math.min(end, front.value)
  const count = Math.min(64, Math.max(3, Math.ceil((last - begin) / 2)))
  const there: string[] = []
  const back: string[] = []
  for (let k = 0; k <= count; k++) {
    // More pieces near the round front.
    const along = begin + (last - begin) * (last < end ? 1 - (1 - k / count) ** 2 : k / count)
    const t = third > 0 ? clamp((along - bend) / (end - bend)) : 0
    const [low, high] = sides((size + (goal - size) * t * t * (3 - 2 * t)) * swell(along))
    there.push(at(along, low))
    back.unshift(at(along, high))
  }
  return `M${[...there, ...back].join('L')}Z`
}))

const labels = computed(() => pickLabels(steps.value.length, length.value, vertical.value ? 18 : 1).map((i) => {
  const step = steps.value[i]!
  const begin = i * band.value
  const base = { i, short: step.short, share: step.share, line: begin, opacity: clamp((front.value - begin) / tongue.value * 1.6) }
  if (!vertical.value) return { ...base, name: fit(step.name, band.value - PAD * 1.5), x: begin + (i > 0 && props.grid ? PAD : space.value / 2), y: 14 }
  const numbers = labelWidth([`${step.short} ${step.share}`], NAME) + 14
  return { ...base, name: fit(step.name, column.value - (oneLine.value ? numbers : 0)), x: 0, y: begin + (oneLine.value ? Math.max(12, Math.min(20, band.value / 2 + 5)) : 20) }
}))

/** Thin lines between the steps. They stop at the shape, so the space inside it stays empty. */
const dividers = computed(() => !props.grid ? '' : labels.value.filter(({ i }) => i > 0).map(({ i, line }) => {
  const around = [sizes.value[i]!, Number.isFinite(sizes.value[i]) && props.flow > 0 ? 0 : sizes.value[i - 1]!].filter(Number.isFinite)
  const [low, high] = sides(Math.max(0, ...around))
  const end = vertical.value ? width.value : props.height
  return `M${at(line, 0)}L${at(line, Math.max(0, low - 6))}${high + 6 < end ? `M${at(line, high + 6)}L${at(line, end)}` : ''}`
}).join(''))

/** Only the shape itself reacts, not the space around it. */
function locate(x: number, y: number): number | null {
  const [along, side] = vertical.value ? [y, x] : [x, y]
  const i = Math.floor(along / band.value)
  const size = sizes.value[i]
  if (size === undefined || !Number.isFinite(size)) return null
  const [begin, end] = [i * band.value, (i + 1) * band.value]
  const edge = Math.max(0, space.value / 2 - 2)
  if ((i > 0 && along < begin + edge) || (i < sizes.value.length - 1 && along > end - edge)) return null
  const next = sizes.value[i + 1] ?? Number.NaN
  const bending = band.value * clamp(props.flow / 100)
  const t = bending > 0 ? clamp((along - end + bending) / bending) : 0
  const [low, high] = sides((size + ((Number.isFinite(next) ? next : size) - size) * t * t * (3 - 2 * t)) * growth(i))
  // A little more, or you can't hit a step of one pixel.
  return side >= low - 2 && side <= high + 2 ? i : null
}

/** The active step grows this many times across, so it gets GROW pixels bigger. Along it stays the same. */
function growth(i: number): number {
  const size = Math.max(...[sizes.value[i], sizes.value[i + 1]].filter(value => Number.isFinite(value)) as number[], 1)
  return active.value === i ? (size + GROW) / size : 1
}
function grown(i: number): { transform: string, transformOrigin: string } {
  const middle = (sides(0)[0] + sides(0)[1]) / 2
  return vertical.value
    ? { transform: `scale(${growth(i)}, 1)`, transformOrigin: `${middle}px 0` }
    : { transform: `scale(1, ${growth(i)})`, transformOrigin: `0 ${middle}px` }
}
const tip = computed(() => {
  const i = active.value
  const step = i === null ? undefined : steps.value[i]
  if (i === null || !step) return null
  const [low, high] = sides(Number.isFinite(sizes.value[i]) ? sizes.value[i]! : 0)
  const middle = (i + 0.5) * band.value
  const half = width.value / 2
  // Beside the step instead of on top of it. The frame puts the tooltip right of x in the left half, and left of x in the right half.
  const beside = middle <= half ? Math.min(half, middle + band.value / 2 - 6) : Math.max(half + 0.1, middle - band.value / 2 + 6)
  // Vertical: below the step, or above it in the lower half. The frame moves the tooltip up by its own height as y grows.
  const goal = middle <= props.height / 2 ? middle + band.value / 2 + 6 : middle - band.value / 2 - 6 - TIP
  const near = clamp(goal / Math.max(1, props.height - TIP)) * props.height
  return {
    x: vertical.value ? Math.min(half, high) : beside, y: vertical.value ? near : (low + high) / 2, title: step.name,
    rows: [{ value: show(step.value), label: step.share, color: step.color }, ...(step.loss ? [step.loss] : [])],
  }
})
const table = computed(() => ({
  columns: ['Step', 'Value', 'Share of the first step', 'Change since the previous step'],
  rows: steps.value.map(step => [step.name, show(step.value), step.share || '–', step.change || '–']),
}))
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:progress="progress" v-model:active="active"
    class="remco-funnel-chart" :label :height :table :tip :locate :count="data.length" :duration :start :loading placeholder="bars"
  >
    <path v-if="dividers" class="grid" :d="dividers" />
    <path
      v-for="(step, i) in steps" :key="i" class="step" :class="{ 'is-dimmed': active !== null && active !== i }"
      :d="paths[i]" :style="{ fill: step.color, ...grown(i) }"
    />
    <g v-for="item in labels" :key="item.i" class="label" :opacity="item.opacity < 1 ? item.opacity : undefined">
      <text class="name" :x="item.x" :y="item.y">{{ item.name }}</text>
      <text v-if="oneLine" class="number is-small" :x="column" :y="item.y" text-anchor="end">{{ item.short }}<tspan v-if="item.share" class="share" dx="6">{{ item.share }}</tspan></text>
      <text v-else-if="vertical" class="number is-small" :x="item.x" :y="item.y + 19">{{ item.short }}<tspan v-if="item.share" class="share" dx="8">{{ item.share }}</tspan></text>
      <template v-else>
        <text class="number" :x="item.x" :y="item.y + 27">{{ item.short }}</text>
        <text class="share" :x="item.x" :y="item.y + 48">{{ item.share }}</text>
      </template>
    </g>
  </ChartFrame>
</template>

<style scoped>
.grid {
  stroke: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
  shape-rendering: crispedges;
}

.step {
  transition: opacity 0.35s ease, transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.is-dimmed {
  opacity: 0.45;
}

.name,
.share {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 13px;
  font-weight: 400;
}

.number {
  fill: var(--remco-chart-ink, currentcolor);
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.number.is-small {
  font-size: 14px;
  letter-spacing: 0;
}

.number,
.share {
  font-variant-numeric: tabular-nums;
}

@media (prefers-reduced-motion: reduce) {
  .step {
    transition: none;
  }
}
</style>
