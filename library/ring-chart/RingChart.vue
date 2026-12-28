<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { arcPath, enter, formatCompact, formatNumber, onCircle } from '../_shared/chart'
import { chartColor } from '../_shared/chartColors'
import { useSmooth } from '../_shared/useSmooth'

interface Ring { label: string, value: number | null, max: number, color?: string }

const props = withDefaults(defineProps<{
  /** One object per ring, from the outside in. `max` is the goal: a full circle. */
  data: Ring[]
  /** What the chart shows, for screen readers. */
  label: string
  height?: number
  thickness?: number
  gap?: number
  /** How strong the track behind a ring is, in % of its colour. */
  track?: number
  names?: 'numbers' | 'percent' | 'none'
  /** The headings of the table for screen readers. */
  columns?: string[]
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number, ring: Ring) => string
}>(), {
  height: 320, thickness: 22, gap: 5, track: 18, names: 'numbers', columns: () => ['Name', 'Value', 'Goal', 'Progress'],
  loading: false, duration: 1.8, start: 85, format: undefined,
})

// The plot is a square: as wide as `height`, or narrower when there is no room.
const size = ref(props.height)
const progress = ref(1)
const active = ref<number | null>(null)
const focused = ref<number | null>(null)
const id = useId()

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
/** 1 is the whole goal, NaN when it can't be said. */
const shareOf = ({ value, max }: Ring) => isNumber(value) && isNumber(max) && max > 0 ? value / max : Number.NaN
/** After three rounds only the place of the end still says something. */
const turnsOf = (share: number) => !(share > 0) ? 0 : share > 4 ? 3 + share % 1 : share

function percent(share: number): string {
  if (!Number.isFinite(share)) return '–'
  if (share > 0 && share < 0.01) return '<1%'
  // 99.7% is not there yet.
  const rounded = share < 1 ? Math.min(99, Math.round(share * 100)) : Math.floor(share * 100 + 1e-6)
  return `${formatCompact(rounded)}%`
}
const show = (value: number | null, ring: Ring) => isNumber(value) ? (props.format ?? formatNumber)(value, ring) : '–'

const turns = useSmooth(() => props.data.map(ring => turnsOf(shareOf(ring))))

/** Thickness and gap in pixels, thinner when all rings together would fill up the middle. */
const band = computed(() => {
  const thickness = Math.max(1, props.thickness)
  const gap = Math.max(0, props.gap)
  const count = Math.max(1, props.data.length)
  const fit = Math.min(1, size.value * 0.36 / (count * thickness + (count - 1) * gap))
  return { thickness: thickness * fit, gap: gap * fit }
})
const hole = computed(() => {
  const count = Math.max(1, props.data.length)
  return Math.max(0, 1 - 2 * (count * band.value.thickness + (count - 1) * band.value.gap) / size.value)
})
const radiusOf = (i: number) => size.value / 2 - band.value.thickness / 2 - i * (band.value.thickness + band.value.gap)

const rings = computed(() => props.data.map((ring, i) => {
  const share = shareOf(ring)
  return { ring, color: chartColor(i, ring.color), value: show(ring.value, ring), goal: show(ring.max, ring), percent: percent(share) }
}))

/** The line through the middle of a ring, from one turn to another. */
function bow(radius: number, from: number, to: number): string {
  const middle = size.value / 2
  const at = (turn: number) => {
    const { x, y } = onCircle(middle, middle, radius, turn)
    return `${x.toFixed(2)},${y.toFixed(2)}`
  }
  const arc = `A${radius.toFixed(2)},${radius.toFixed(2)} 0 0 1`
  // In two halves, because one arc can't draw a full circle.
  return `M${at(from)}${arc} ${at((from + to) / 2)}${arc} ${at(to)}`
}

const marks = computed(() => props.data.map((_, i) => {
  const { thickness } = band.value
  const radius = radiusOf(i)
  const entered = enter(progress.value, i, props.data.length, 0.55)
  const turn = (turns.value[i] ?? 0) * entered
  const length = turn * radius * Math.PI * 2
  // How far the round end has moved over the round start, from 0 to 1.
  const over = Math.min(1, Math.max(0, (length - radius * Math.PI * 2) / thickness + 1.5))
  return {
    entered, radius, over,
    // A very short ring is a dot that grows, so little never looks like a lot.
    width: Math.min(thickness, length * 2),
    body: turn > 0 ? bow(radius, 0, Math.min(1, turn)) : '',
    end: over > 0 ? bow(radius, turn - 0.2, turn) : '',
    shadow: onCircle(size.value / 2, size.value / 2, radius, turn + thickness * 0.14 / (radius * Math.PI * 2)),
    clip: arcPath(size.value / 2, size.value / 2, radius - thickness / 2, radius + thickness / 2, 0, 1),
    head: onCircle(size.value / 2, size.value / 2, radius, turn),
  }
}))

function locate(x: number, y: number): number | null {
  if (props.data.length === 0) return null
  const { thickness, gap } = band.value
  const distance = Math.hypot(x - size.value / 2, y - size.value / 2)
  const i = Math.min(props.data.length - 1, Math.max(0, Math.round((radiusOf(0) - distance) / (thickness + gap))))
  return Math.abs(distance - radiusOf(i)) <= Math.max(thickness, 24) / 2 + 6 ? i : null
}

const highlighted = computed(() => active.value ?? focused.value)
const isDimmed = (i: number) => highlighted.value !== null && highlighted.value !== i
const tip = computed(() => {
  const i = active.value
  const item = i === null ? undefined : rings.value[i]
  if (i === null || !item) return null
  return { ...marks.value[i]!.head, title: item.ring.label, rows: [{ value: item.percent, label: `${item.value} / ${item.goal}`, color: item.color }] }
})
const table = computed(() => ({
  columns: props.columns,
  rows: rings.value.map(({ ring, value, goal, percent }) => [ring.label, value, goal, percent]),
}))
</script>

<template>
  <div class="remco-ring-chart">
    <div class="rings" :style="{ flexBasis: `${height}px` }">
      <ChartFrame
        v-model:width="size" v-model:progress="progress" v-model:active="active"
        :label :height="size" :table :tip :locate :count="data.length" :duration :start :loading placeholder="circle"
      >
        <defs>
          <radialGradient :id="`${id}-shadow`">
            <stop offset="0.5" stop-color="#000" stop-opacity="0.6" />
            <stop offset="0.7" stop-color="#000" stop-opacity="0.24" />
            <stop offset="1" stop-color="#000" stop-opacity="0" />
          </radialGradient>
          <clipPath v-for="(mark, i) in marks" :id="`${id}-${i}`" :key="i"><path :d="mark.clip" /></clipPath>
        </defs>
        <circle v-if="data.length === 0" class="empty" :cx="size / 2" :cy="size / 2" :r="radiusOf(0)" :stroke-width="band.thickness" />
        <g v-for="(mark, i) in marks" :key="i" class="ring" :class="{ 'is-dimmed': isDimmed(i) }" :stroke="rings[i]!.color">
          <circle class="track" :cx="size / 2" :cy="size / 2" :r="mark.radius" :stroke-width="band.thickness" :stroke-opacity="track / 100" />
          <path v-if="mark.body" class="value" :d="mark.body" :stroke-width="mark.width" />
          <template v-if="mark.end">
            <g :clip-path="`url(#${id}-${i})`">
              <circle class="shadow" :cx="mark.shadow.x" :cy="mark.shadow.y" :r="band.thickness" :fill="`url(#${id}-shadow)`" :opacity="mark.over" />
            </g>
            <path class="end" :d="mark.end" :stroke-width="mark.width" />
          </template>
        </g>
      </ChartFrame>
      <!-- Makes room for the tooltip, which would cut through the text. -->
      <div class="middle" :class="{ 'is-hidden': tip }" :style="{ width: `${hole * 100}%` }">
        <div class="content">
          <slot><span v-if="rings.length === 1" class="percent" aria-hidden="true">{{ rings[0]!.percent }}</span></slot>
        </div>
      </div>
    </div>
    <!-- Screen readers get the same names and numbers from the table. -->
    <ul v-if="names !== 'none' && rings.length > 0" class="names" :class="{ 'is-compact': rings.length > 5 }" aria-hidden="true">
      <li
        v-for="(item, i) in rings" :key="i" :class="{ 'is-dimmed': isDimmed(i) }" :style="{ '--entered': marks[i]!.entered }"
        @pointerenter="focused = i" @pointerleave="focused = null"
      >
        <span class="name"><span class="swatch" :style="{ background: item.color }" />{{ item.ring.label }}</span>
        <span class="numbers">
          <template v-if="names === 'percent'">{{ item.percent }}</template>
          <template v-else>{{ item.value }} <span class="goal">/ {{ item.goal }}</span></template>
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.remco-ring-chart {
  display: flex;
  flex-wrap: wrap;
  gap: 28px 56px;
  align-items: center;
  justify-content: center;
  min-width: 0;
  color: var(--remco-chart-ink, currentcolor);
  overflow-wrap: anywhere;
}

.rings {
  position: relative;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
}

/* A square, also before the browser has measured anything. */
.rings :deep(.plot) {
  height: auto !important;
  aspect-ratio: 1;
  border-radius: 50%;
}

.ring,
.names li {
  transition: opacity 0.35s ease;
}

.track,
.value,
.end,
.empty {
  fill: none;
}

.value,
.end {
  stroke-linecap: round;
}

.shadow {
  stroke: none;
}

.empty {
  stroke: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
}

.ring.is-dimmed {
  opacity: 0.25;
}

.middle {
  position: absolute;
  top: 50%;
  left: 50%;
  container-type: inline-size;
  transform: translate(-50%, -50%);
  pointer-events: none;
  transition: opacity 0.35s ease;
}

.middle.is-hidden {
  opacity: 0;
}

.content {
  max-width: 76cqi;
  margin: 0 auto;
  text-align: center;
}

.percent {
  font-size: 27cqi;
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.04em;
  white-space: nowrap;
}

.names {
  display: grid;
  flex: 0 1 auto;
  gap: 22px;
  min-width: 0;
  max-width: min(320px, 100%);
  margin: 0;
  padding: 0;
  list-style: none;
}

.names li {
  margin: 0;
  padding: 0;
  opacity: calc(0.3 + 0.7 * var(--entered));
}

.names li.is-dimmed {
  opacity: 0.4;
}

.name {
  display: flex;
  gap: 9px;
  align-items: baseline;
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 14px;
  line-height: 1.4;
}

.swatch {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.numbers {
  display: block;
  margin-top: 2px;
  padding-left: 19px;
  font-size: 26px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.goal {
  color: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 15px;
  font-weight: 400;
  letter-spacing: 0;
  white-space: nowrap;
}

.is-compact {
  gap: 10px;
  min-width: min(240px, 100%);
}

.is-compact li {
  display: flex;
  gap: 16px;
  align-items: baseline;
  justify-content: space-between;
}

.is-compact .numbers {
  margin: 0;
  padding: 0;
  font-size: 15px;
  letter-spacing: 0;
  text-align: right;
  overflow-wrap: normal;
}

.is-compact .goal {
  font-size: 13px;
}

@media (prefers-reduced-motion: reduce) {
  .ring,
  .middle,
  .names li {
    transition: none;
  }
}
</style>
