<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ChartFrame from '../_shared/ChartFrame.vue'
import { formatCompact, formatNumber, labelWidth } from '../_shared/chart'
import { countryAt, drawMap, ratioOf } from './map'

const props = withDefaults(defineProps<{
  /** One object per country: its ISO 3166 alpha-3 code, such as { country: 'NLD', value: 12 }. */
  data: Array<{ country: string, value: number | null, label?: string }>
  /** What the chart shows, for screen readers. */
  label: string
  region?: 'world' | 'europe' | 'asia' | 'africa' | 'north-america' | 'south-america' | 'oceania'
  steps?: number
  split?: 'even' | 'count'
  gap?: number
  noData?: string
  height?: number
  legend?: boolean
  /** Shows a placeholder instead of the chart. When it turns off, the entrance plays. */
  loading?: boolean
  duration?: number
  start?: number
  format?: (value: number) => string
}>(), { region: 'world', steps: 5, split: 'even', gap: 1, noData: 'No data', height: 560, legend: true, loading: false, duration: 1.8, start: 85, format: undefined })

const LEGEND = 48
const width = ref(640)
const phase = ref<'waiting' | 'playing' | 'done'>('done')
const focused = ref<number | null>(null)
// By code: the order changes with the data, the country under the mouse doesn't.
const activeCode = ref<string | null>(null)

// The map never gets higher than it needs, so a phone has no empty space above it.
const ratio = computed(() => ratioOf(props.region))
const below = computed(() => props.legend ? LEGEND : 0)
const mapHeight = computed(() => Math.max(40, Math.min(props.height - below.value, width.value / ratio.value)))
const shapes = computed(() => drawMap(props.region, width.value, mapHeight.value, Math.min(4, Math.max(0, props.gap))))

const rows = computed(() => new Map(props.data.map(row => [String(row.country).trim().toUpperCase(), row])))
const valueOf = (code: string) => {
  const value = rows.value.get(code)?.value
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
const places = computed(() => shapes.value.filter(shape => shape.inside).map(shape => ({
  shape, name: rows.value.get(shape.code)?.label ?? shape.name, value: valueOf(shape.code),
})))
// From high to low, which is also the order of the arrow keys. Then the ones without a value.
const known = computed(() => places.value.filter(place => place.value !== null).sort((a, b) => b.value! - a.value!))
const parts = computed(() => [...known.value, ...places.value.filter(place => place.value === null)])
const active = computed<number | null>({
  get: () => {
    const i = parts.value.findIndex(({ shape }) => shape.code === activeCode.value)
    return i < 0 ? null : i
  },
  set: (i) => { activeCode.value = i === null ? null : parts.value[i]?.shape.code ?? null },
})
const current = computed(() => active.value === null ? null : parts.value[active.value]!)

/** Two digits are enough for a border between colours: 1,284 becomes 1,300. */
function twoDigits(value: number, round = Math.round): number {
  if (value === 0) return 0
  const power = 10 ** (Math.floor(Math.log10(Math.abs(value))) - 1)
  return Number((round(Number((value / power).toPrecision(12))) * power).toPrecision(12))
}

/** The values where one colour ends and the next begins. All data counts, so a region keeps its colours. */
const limits = computed<number[]>(() => {
  const values = [...rows.value.keys()].map(valueOf).filter(value => value !== null).sort((a, b) => a - b)
  if (values.length === 0) return []
  const count = Math.min(6, Math.max(4, Math.round(props.steps) || 5))
  let [min, max] = [values[0]!, values.at(-1)!]
  if (props.split === 'count' && min < max) {
    const inner = Array.from({ length: count - 1 }, (_, i) => twoDigits(values[Math.floor((i + 1) * values.length / count)]!))
    const all = [twoDigits(min, Math.floor), ...inner, twoDigits(max, Math.ceil)]
    const rising = all.filter((value, i) => i === 0 || value > Math.max(...all.slice(0, i)))
    if (rising.length > 2) return rising
  }
  if (min === max) [min, max] = min === 0 ? [0, 1] : [Math.min(0, min), Math.max(0, max)]
  // The smallest round step with which `count` steps reach from the lowest to the highest value.
  const power = 10 ** Math.floor(Math.log10((max - min) / count))
  const options = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 15, 20].map(factor => factor * power)
  const step = options.find(size => Math.floor(min / size + 1e-9) * size + count * size >= max * (1 - Math.sign(max) * 1e-9)) ?? options.at(-1)!
  const first = Math.floor(min / step + 1e-9)
  return Array.from({ length: count + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)))
})
const count = computed(() => Math.max(0, limits.value.length - 1))
const stepOf = (value: number) => Math.min(count.value - 1, Math.max(0, limits.value.findLastIndex(limit => value >= limit)))

const ACCENT = 'var(--remco-chart-1, #338ced)'
const LOW = `var(--remco-choropleth-chart-low, color-mix(in oklab, ${ACCENT} 62%, var(--remco-chart-surface, Canvas)))`
const HIGH = `var(--remco-choropleth-chart-high, color-mix(in oklab, ${ACCENT} 45%, var(--remco-chart-ink, currentcolor)))`
const NONE = 'var(--remco-choropleth-chart-empty, color-mix(in srgb, currentcolor 13%, transparent))'
// Written once on the chart: repeated on every country, they would make the page much larger.
const colors = computed(() => Object.fromEntries([
  ['--step-none', NONE],
  ...Array.from({ length: count.value }, (_, i) => [`--step-${i}`, `color-mix(in oklab, ${HIGH} ${Math.round(100 * i / Math.max(1, count.value - 1))}%, ${LOW})`]),
]))
const colorOf = (step: number | null) => `var(--step-${step ?? 'none'})`

// The entrance spreads like a ripple from the country with the highest value.
const marks = computed(() => {
  const from = known.value[0]?.shape ?? { x: width.value / 2, y: mapHeight.value / 2 }
  const away = shapes.value.map(shape => Math.hypot(shape.x - from.x, shape.y - from.y))
  const furthest = Math.max(1, ...away)
  return shapes.value.map((shape, i) => {
    const value = shape.inside ? valueOf(shape.code) : null
    const step = value === null ? null : stepOf(value)
    return {
      shape, delay: Math.round(away[i]! / furthest * 100) / 100, color: colorOf(step),
      dimmed: shape.inside && focused.value !== null && focused.value !== (step ?? -1),
    }
  })
})

// No v-model:progress: the browser plays the entrance, so nothing is drawn again per frame.
function onProgress(progress: number): void {
  phase.value = progress >= 1 ? 'done' : progress > 0 ? 'playing' : 'waiting'
}
// The first map is simply there; another region fades in.
const moved = ref(false)
watch(() => props.region, () => { moved.value = true })

const scale = computed(() => {
  const hasEmpty = places.value.some(place => place.value === null)
  const emptySpace = hasEmpty ? labelWidth([props.noData]) + 44 : 0
  const length = count.value === 0 ? 0 : Math.max(120, Math.min(300, width.value - emptySpace))
  const each = length / Math.max(1, count.value)
  const labels = limits.value.map(formatCompact)
  // Every number when there is room, otherwise only the first and the last.
  const fits = labelWidth(labels) + 10 <= each
  return {
    // Below the left edge of the map, when that is narrower than the page.
    x: props.region === 'world' ? Math.max(0, Math.min((width.value - mapHeight.value * ratio.value) / 2, width.value - length - emptySpace)) : 0,
    each, length, empty: hasEmpty ? (length > 0 ? length + 24 : 0) : null,
    labels: labels.map((text, i) => ({ text, x: i * each, anchor: i === 0 ? 'start' : i === count.value ? 'end' : 'middle' } as const))
      .filter((_, i) => fits || i === 0 || i === count.value),
  }
})
const pointer = computed(() => {
  const value = current.value?.value
  if (value === null || value === undefined) return null
  const step = stepOf(value)
  const [from, to] = [limits.value[step]!, limits.value[step + 1]!]
  return (step + (value - from) / (to - from)) * scale.value.each
})

function locate(x: number, y: number): number | null {
  const found = y > mapHeight.value + 6 ? null : countryAt(shapes.value, x, y)
  const i = found ? parts.value.findIndex(({ shape }) => shape === found) : -1
  return i < 0 ? null : i
}
const show = (value: number | null) => value === null ? props.noData : (props.format ?? formatNumber)(value)
const tip = computed(() => {
  if (!current.value) return null
  const { shape, name, value } = current.value
  return { x: shape.x, y: shape.y, title: name, rows: [{ value: show(value), color: value === null ? undefined : colorOf(stepOf(value)) }] }
})
const table = computed(() => {
  const drawn = new Set(shapes.value.map(shape => shape.code))
  // Countries too small for this map are still in the table.
  const others = props.region !== 'world' ? [] : [...rows.value].filter(([code]) => !drawn.has(code)).map(([code, row]) => [row.label ?? code, show(valueOf(code))])
  return { columns: ['Country', 'Value'], rows: [...known.value.map(({ name, value }) => [name, show(value)]), ...others] }
})
</script>

<template>
  <ChartFrame
    v-model:width="width" v-model:active="active" class="remco-choropleth-chart"
    :style="{ ...colors, '--map-ratio': ratio, '--map-max': `${height - below}px`, '--map-below': `${below}px` }"
    :label :height="mapHeight + below" :table :tip :locate :count="known.length" :duration :start :loading placeholder="dots" @update:progress="onProgress"
  >
    <g :key="region" class="map" :class="[`is-${phase}`, { 'is-new': moved }]" :style="{ '--wave': `${duration}s` }">
      <path
        v-for="mark in marks" :key="mark.shape.code" v-memo="[mark.shape, mark.color, mark.delay, mark.dimmed]"
        class="country" :class="{ 'is-dimmed': mark.dimmed, 'is-around': !mark.shape.inside }"
        :d="mark.shape.d" :data-country="mark.shape.code" :style="{ 'fill': mark.color, '--delay': mark.delay }"
      />
    </g>
    <path v-if="current" class="outline" :d="current.shape.d" />

    <g v-if="legend" class="scale" :transform="`translate(${scale.x} ${mapHeight + 22})`">
      <g v-for="i in count" :key="i" class="step" @pointerenter="focused = i - 1" @pointerleave="focused = null">
        <rect :x="(i - 1) * scale.each" y="-9" :width="scale.each" height="32" fill="transparent" />
        <rect
          class="swatch" :class="{ 'is-dimmed': focused !== null && focused !== i - 1 }"
          :x="(i - 1) * scale.each + (i > 1 ? 1 : 0)" :width="scale.each - (i > 1 ? 1 : 0) - (i < count ? 1 : 0)" height="6" rx="1.5" :style="{ fill: colorOf(i - 1) }"
        />
      </g>
      <text v-for="item in scale.labels" :key="item.x" :x="item.x" y="22" :text-anchor="item.anchor">{{ item.text }}</text>
      <path v-if="pointer !== null" class="pointer" d="M-4.5,-9h9l-4.5,6z" :style="{ transform: `translateX(${pointer}px)` }" />
      <g v-if="scale.empty !== null" :transform="`translate(${scale.empty} 0)`" @pointerenter="focused = -1" @pointerleave="focused = null">
        <rect y="-9" :width="labelWidth([noData]) + 20" height="32" fill="transparent" />
        <rect class="swatch" :class="{ 'is-dimmed': focused !== null && focused !== -1 }" width="14" height="6" rx="1.5" :style="{ fill: colorOf(null) }" />
        <text y="22">{{ noData }}</text>
      </g>
    </g>
  </ChartFrame>
</template>

<style scoped>
/* The same height as in the script, so the page doesn't jump when that takes over. */
.remco-choropleth-chart :deep(.plot) {
  box-sizing: content-box;
  width: 100%;
  height: auto !important;
  min-height: 0;
  max-height: var(--map-max);
  padding-bottom: var(--map-below);
  aspect-ratio: var(--map-ratio);
}

.remco-choropleth-chart :deep(.plot > svg) {
  height: calc(100% + var(--map-below));
}

.country {
  fill-rule: evenodd;
  transition: fill 0.7s ease, opacity 0.2s ease;
}

.is-around {
  opacity: 0.4;
}

.is-dimmed {
  opacity: 0.18;
}

.is-waiting .country {
  opacity: 0;
}

/* The last country is there just before the frame says that the entrance is over. */
.is-playing .country {
  transform-box: fill-box;
  transform-origin: center;
  animation: appear calc(var(--wave) * 0.4) cubic-bezier(0.2, 0.7, 0.2, 1) calc(var(--wave) * 0.56 * var(--delay)) backwards;
}

@keyframes appear {
  from {
    opacity: 0;
    transform: scale(0.5);
  }
}

.is-new {
  animation: fade 0.6s ease;
}

@keyframes fade {
  from {
    opacity: 0;
  }
}

.outline {
  fill: none;
  stroke: var(--remco-chart-ink, currentcolor);
  stroke-width: 1.5;
  stroke-linejoin: round;
}

.swatch {
  transition: fill 0.7s ease, opacity 0.2s ease;
}

.pointer {
  fill: currentcolor;
  transition: transform 0.25s ease-out;
}

text {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

@media (prefers-reduced-motion: reduce) {
  .country,
  .swatch,
  .pointer {
    transition: none;
  }

  .is-new {
    animation: none;
  }
}
</style>
