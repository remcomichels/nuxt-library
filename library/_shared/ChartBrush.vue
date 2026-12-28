<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { linear, linePath } from './chart'

// A small strip below a chart with all of the data. Drag the window or its ends
// to zoom in. The chart shows the rows from `range[0]` to `range[1]`.
const props = defineProps<{
  /** One small line per series, over all rows. */
  lines: Array<{ values: number[], color: string }>
  /** The names of the rows, for screen readers. */
  names: string[]
  /** Pixels on the left and right that line it up with the plot. */
  left: number
  right: number
}>()
const range = defineModel<[number, number]>('range', { required: true })
/** While someone drags, the chart follows at once instead of gliding. */
const dragging = defineModel<boolean>('dragging', { default: false })

const HEIGHT = 40
const LEAST = 2 // rows that always stay in sight
const strip = useTemplateRef<HTMLElement>('strip')
const last = computed(() => Math.max(1, props.names.length - 1))
const paths = computed(() => {
  const known = props.lines.flatMap(line => line.values).filter(Number.isFinite)
  const toY = linear([known.reduce((a, b) => Math.min(a, b), 0), known.reduce((a, b) => Math.max(a, b), 0)], [HEIGHT - 4, 4])
  return props.lines.map(line => ({ color: line.color, d: linePath(line.values.map((value, i) => ({ x: i / last.value * 1000, y: toY(value) })), 'straight') }))
})
const place = (row: number) => `${row / last.value * 100}%`

let grip: { part: 'start' | 'end' | 'both', x: number, range: [number, number] } | null = null
const held = ref<string | null>(null)

function move(part: 'start' | 'end' | 'both', [from, to]: [number, number], by: number): void {
  const least = Math.min(LEAST, last.value)
  if (part === 'start') from = Math.max(0, Math.min(to - least, from + by))
  else if (part === 'end') to = Math.min(last.value, Math.max(from + least, to + by))
  else {
    by = Math.max(-from, Math.min(last.value - to, by))
    from += by
    to += by
  }
  if (from !== range.value[0] || to !== range.value[1]) range.value = [from, to]
}
function onDown(event: PointerEvent, part: 'start' | 'end' | 'both'): void {
  if (event.button !== 0) return
  grip = { part, x: event.clientX, range: [...range.value] }
  held.value = part
  dragging.value = true
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}
function onMove(event: PointerEvent): void {
  const wide = strip.value?.getBoundingClientRect().width
  if (grip && wide) move(grip.part, grip.range, Math.round((event.clientX - grip.x) / wide * last.value))
}
function onUp(): void {
  grip = held.value = null
  dragging.value = false
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onUp)
}
function onKey(event: KeyboardEvent, part: 'start' | 'end' | 'both'): void {
  const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -last.value, End: last.value }[event.key]
  if (by === undefined) return
  event.preventDefault()
  move(part, range.value, by)
}
onBeforeUnmount(onUp)
</script>

<template>
  <div class="brush" :style="{ marginLeft: `${left}px`, marginRight: `${right}px` }">
    <div ref="strip" class="strip" @dblclick="range = [0, last]">
      <svg :viewBox="`0 0 1000 ${HEIGHT}`" preserveAspectRatio="none" aria-hidden="true">
        <path v-for="(path, i) in paths" :key="i" :d="path.d" :stroke="path.color" />
      </svg>
      <div class="outside" :style="{ left: 0, width: place(range[0]) }" />
      <div class="outside" :style="{ right: 0, width: place(last - range[1]) }" />
      <div class="window" :class="{ 'is-held': held }" :style="{ left: place(range[0]), right: place(last - range[1]) }" @pointerdown="onDown($event, 'both')" />
      <div
        v-for="part in (['start', 'end'] as const)" :key="part" class="handle" role="slider" tabindex="0" aria-orientation="horizontal"
        :aria-label="part === 'start' ? 'First shown' : 'Last shown'" :aria-valuemin="0" :aria-valuemax="last"
        :aria-valuenow="range[part === 'start' ? 0 : 1]" :aria-valuetext="names[range[part === 'start' ? 0 : 1]]"
        :style="{ left: place(range[part === 'start' ? 0 : 1]) }" @pointerdown="onDown($event, part)" @keydown="onKey($event, part)"
      />
    </div>
  </div>
</template>

<style scoped>
.brush {
  padding-top: 14px;
}

.strip {
  position: relative;
  height: 40px;
  border-radius: 6px;
  background: color-mix(in srgb, currentcolor 6%, transparent);
  touch-action: pan-y;
  user-select: none;
}

svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

path {
  fill: none;
  stroke-width: 1.5;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.outside {
  position: absolute;
  top: 0;
  bottom: 0;
  background: color-mix(in srgb, var(--remco-chart-surface, Canvas) 65%, transparent);
  pointer-events: none;
}

.window {
  position: absolute;
  top: 0;
  bottom: 0;
  border: 1px solid color-mix(in srgb, currentcolor 40%, transparent);
  border-radius: 6px;
  cursor: grab;
}

.window.is-held {
  cursor: grabbing;
}

/* 24px wide to grab, a thin line to see. */
.handle {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 24px;
  margin-left: -12px;
  outline: none;
  cursor: ew-resize;
}

.handle::before {
  content: '';
  position: absolute;
  top: 10px;
  bottom: 10px;
  left: 10px;
  width: 4px;
  border-radius: 4px;
  background: currentcolor;
  box-shadow: 0 0 0 3px var(--remco-chart-surface, Canvas);
}

.handle:focus-visible::before {
  outline: 2px solid currentcolor;
  outline-offset: 4px;
}
</style>
