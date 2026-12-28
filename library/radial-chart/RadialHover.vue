<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { onCircle } from '../_shared/chart'
import { useGlide } from '../_shared/useGlide'
import { radiusAt, rayLine, wedge } from './radial'
import type { Polar } from './radial'

// What follows the mouse in a chart with lines: the bright slice of the lines, a
// thin line outwards and a dot on every line. Its own component, so the rest of
// the chart isn't drawn again while it glides.
const props = defineProps<{
  /** The angle of the active moment, in turns. */
  turn: number | null
  /** How wide the bright slice is, in turns. */
  wide: number
  inner: number
  outer: number
  round: boolean
  lines: Array<{ key: string, d: string, color: string, points: Polar[], area?: string, paint?: string, opacity?: number, dimmed: boolean }>
}>()

const id = useId()
/** Keeps the last place, so the slice can fade out where it is. Counts on past a full turn, so December to January is one step. */
const place = ref(props.turn)
watch(() => props.turn, (next) => {
  if (next === null) return
  const now = place.value
  place.value = now === null ? next : props.round ? now + ((next - now) % 1 + 1.5) % 1 - 0.5 : next
}, { flush: 'sync' })
const glide = useGlide(() => place.value === null ? null : [place.value * 360], 0.34)
const at = computed(() => glide.value ? glide.value[0]! / 360 : null)
const dots = computed(() => at.value === null
  ? []
  : props.lines.flatMap((line) => {
      const radius = radiusAt(line.points, props.round ? ((at.value! % 1) + 1) % 1 : at.value!, props.round)
      return Number.isFinite(radius) && !line.dimmed ? [{ ...onCircle(0, 0, radius, at.value!), key: line.key, color: line.color }] : []
    }))
</script>

<template>
  <g v-if="at !== null" class="hover" :class="{ 'is-shown': turn !== null }">
    <clipPath :id><path :d="wedge(0, 0, 0, outer + 20, at - wide / 2, at + wide / 2)" /></clipPath>
    <path class="ray" :d="rayLine(at, inner, outer)" />
    <g :clip-path="`url(#${id})`">
      <template v-for="line in lines" :key="line.key">
        <path v-if="line.area && !line.dimmed" :d="line.area" :fill="line.paint" :fill-opacity="line.opacity" fill-rule="evenodd" />
        <path v-if="!line.dimmed" class="bright" :d="line.d" :stroke="line.color" />
      </template>
    </g>
    <circle v-for="dot in dots" :key="dot.key" class="dot" :cx="dot.x" :cy="dot.y" r="5" :fill="dot.color" />
  </g>
</template>

<style scoped>
.hover {
  opacity: 0;
  transition: opacity 0.35s ease;
}

.hover.is-shown {
  opacity: 1;
}

.ray {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
}

.bright {
  fill: none;
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.dot {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
}

@media (prefers-reduced-motion: reduce) {
  .hover {
    transition: none;
  }
}
</style>
