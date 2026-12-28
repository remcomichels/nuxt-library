<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, useTemplateRef, watch } from 'vue'
import ChartTooltip from './ChartTooltip.vue'
import { magnet, MARKER } from './chart'
import type { ChartLegendItem, ChartTable, ChartTip } from './chart'
import { useRaf } from './useRaf'
import { useReducedMotion } from './useReducedMotion'
import { whenReached } from './whenReached'

// Everything around the marks of a chart: size, entrance, legend, tooltip,
// mouse, touch, keyboard and a table for screen readers. The chart draws its
// marks in the slot, which is inside an <svg> of `width` × `height` pixels.
const props = withDefaults(defineProps<{
  /** What the chart shows, for screen readers. */
  label: string
  height: number
  /** The same numbers as a table, for screen readers. */
  table: ChartTable
  legend?: ChartLegendItem[]
  /** What to show for the `active` part, or null. */
  tip?: ChartTip | null
  /** Keeps the tooltip away, while the marker does show. */
  hideTip?: boolean
  /** How many parts the arrow keys can walk through. */
  count?: number
  /** Which part is at this place in the chart? */
  locate?: (x: number, y: number) => number | null
  /** The x of every part. With this, ChartHover and the tooltip follow the mouse between the parts. */
  xs?: number[]
  /** Seconds the entrance takes. 0 skips it. */
  duration?: number
  /** Plays when the top edge is this far down the screen, in % of its height. */
  start?: number
}>(), { legend: () => [], tip: null, hideTip: false, count: 0, locate: undefined, xs: undefined, duration: 1.2, start: 85 })

/** The real width in pixels. 640 on the server, where nobody knows it. */
const width = defineModel<number>('width', { default: 640 })
/** The entrance, from 0 to 1 at a steady speed. 1 on the server. */
const progress = defineModel<number>('progress', { default: 1 })
/** The part under the mouse, finger or keyboard. */
const active = defineModel<number | null>('active', { default: null })
/** The legend item under the mouse. */
const focused = defineModel<number | null>('focused', { default: null })

const plot = useTemplateRef<HTMLElement>('plot')
const { add } = useRaf()
const { reduced } = useReducedMotion()
const withKeyboard = ref(false)
let resizeObserver: ResizeObserver | undefined
let resizeFrame = 0
let stopWaiting: (() => void) | undefined
let stopLoop: (() => void) | undefined
let done = 1

function measure(): void {
  const measured = plot.value?.clientWidth
  if (measured && measured !== width.value) width.value = measured
}

function finish(): void {
  stopWaiting?.()
  stopLoop?.()
  stopWaiting = stopLoop = undefined
  done = progress.value = 1
}

function play(): void {
  finish()
  if (reduced.value || !(props.duration > 0) || !plot.value) return
  done = progress.value = 0
  stopWaiting = whenReached(plot.value, props.start, () => {
    stopLoop = add((_time, deltaTime) => {
      done += deltaTime / 1000 / props.duration
      if (done >= 1) finish()
      else progress.value = done
    })
  })
}

/** The mouse, while it moves. When it rests, the marker goes to the active part itself. */
const pointer = ref<number | null>(null)
let restTimer: ReturnType<typeof setTimeout> | undefined
provide(MARKER, computed(() => {
  if (!props.tip) return null
  return pointer.value === null || !props.xs || reduced.value ? props.tip.x : magnet(props.xs, pointer.value)
}))

function point(event: PointerEvent): void {
  const box = plot.value?.getBoundingClientRect()
  if (!box?.width || !props.locate) return
  withKeyboard.value = false
  const x = (event.clientX - box.left) * width.value / box.width
  active.value = props.locate(x, (event.clientY - box.top) * props.height / box.height)
  pointer.value = x
  clearTimeout(restTimer)
  restTimer = setTimeout(() => { pointer.value = null }, 160)
}

function leave(event: PointerEvent): void {
  // A finger that lifts also leaves. Then the tooltip stays, so you can read it.
  if (event.pointerType !== 'touch') active.value = null
}

function touchOutside(event: PointerEvent): void {
  if (active.value !== null && !plot.value?.contains(event.target as Node)) active.value = null
}

function onKey(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const last = props.count - 1
  const now = active.value
  if (event.key === 'Escape') {
    active.value = null
    return
  }
  const next = {
    ArrowRight: now === null ? 0 : Math.min(last, now + 1),
    ArrowDown: now === null ? 0 : Math.min(last, now + 1),
    ArrowLeft: now === null ? last : Math.max(0, now - 1),
    ArrowUp: now === null ? last : Math.max(0, now - 1),
    Home: 0,
    End: last,
  }[event.key]
  if (next === undefined || last < 0) return
  event.preventDefault()
  pointer.value = null
  withKeyboard.value = true
  active.value = next
}

const spoken = computed(() => {
  if (!withKeyboard.value || !props.tip) return ''
  const rows = props.tip.rows.map(row => [row.label, row.value].filter(Boolean).join(' '))
  return [props.tip.title, ...rows].filter(Boolean).join(', ')
})

onMounted(() => {
  measure()
  play()
  resizeObserver = new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame)
    resizeFrame = requestAnimationFrame(measure)
  })
  if (plot.value) resizeObserver.observe(plot.value)
  window.addEventListener('beforeprint', finish)
  document.addEventListener('pointerdown', touchOutside)
})
onBeforeUnmount(() => {
  stopWaiting?.()
  stopLoop?.()
  clearTimeout(restTimer)
  resizeObserver?.disconnect()
  cancelAnimationFrame(resizeFrame)
  window.removeEventListener('beforeprint', finish)
  document.removeEventListener('pointerdown', touchOutside)
})
watch(() => [props.duration, props.start], play)
watch(reduced, (isReduced) => { if (isReduced) finish() })
// The data can become shorter while a part is active.
watch(() => props.count, (count) => { if (active.value !== null && active.value >= count) active.value = null })
</script>

<template>
  <figure class="remco-chart">
    <ul v-if="legend.length > 0" class="legend">
      <li v-for="(item, i) in legend" :key="i" @pointerenter="focused = i" @pointerleave="focused = null">
        <span class="swatch" :class="{ 'is-line': item.shape === 'line' }" :style="{ background: item.color }" />{{ item.label }}
      </li>
    </ul>
    <div class="body">
      <div
        ref="plot" class="plot" role="img" :aria-label="label" :tabindex="count > 0 ? 0 : undefined" :style="{ height: `${height}px` }"
        @pointermove="point" @pointerdown="point" @pointerleave="leave" @pointercancel="active = null" @keydown="onKey" @blur="active = null"
      >
        <svg :viewBox="`0 0 ${width} ${height}`" aria-hidden="true">
          <slot />
        </svg>
      </div>
      <ChartTooltip :tip="hideTip ? null : tip" :width :height />
    </div>
    <p class="hidden" aria-live="polite">{{ spoken }}</p>
    <!-- Only drawn again for new data, not on every frame or pointer move. -->
    <div v-memo="[table, label]" class="hidden">
      <table>
        <caption>{{ label }}</caption>
        <thead><tr><th v-for="(column, i) in table.columns" :key="i" scope="col">{{ column }}</th></tr></thead>
        <tbody>
          <tr v-for="(row, i) in table.rows" :key="i">
            <template v-for="(cell, j) in row" :key="j">
              <th v-if="j === 0" scope="row">{{ cell }}</th>
              <td v-else>{{ cell }}</td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
  </figure>
</template>

<style scoped>
.remco-chart {
  position: relative;
  min-width: 0;
  margin: 0;
  color: var(--remco-chart-ink, currentcolor);
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  margin: 0 0 16px;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 1.4;
}

.legend li {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 0;
  padding: 0;
}

.swatch {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.swatch.is-line {
  width: 14px;
  height: 2px;
  border-radius: 2px;
}

.body {
  position: relative;
}

.plot {
  border-radius: 6px;
  outline: none;
  touch-action: pan-y;
  -webkit-tap-highlight-color: transparent;
}

.plot:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 6px;
}

svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

/* Only for screen readers. */
.hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
