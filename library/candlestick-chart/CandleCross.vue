<script setup lang="ts">
import { computed, inject } from 'vue'
import { labelWidth, MARKER } from '../_shared/chart'
import { useGlide } from '../_shared/useGlide'

// The big cross: one line on the candle, one at the height of the mouse, with
// its value on the right axis. Its own component, so the candles aren't drawn
// again while it moves.
const props = defineProps<{
  /** The height of the level line, in pixels. */
  y: number
  top: number
  bottom: number
  right: number
  /** The text for the axis at this height. Empty where there is no value. */
  valueAt: (y: number) => string
  /** Seconds the visitor has to hold, while they do. */
  waiting: number | null
}>()

const marker = inject(MARKER, undefined)
const across = useGlide(() => typeof marker?.value === 'number' ? [marker.value] : null, 0.34)
const down = useGlide(() => typeof marker?.value === 'number' ? [props.y] : null, 0.12)
const x = computed(() => across.value?.[0] ?? null)
const level = computed(() => down.value?.[0] ?? props.y)
const value = computed(() => props.valueAt(level.value))
</script>

<template>
  <Transition name="cross">
    <g v-if="x !== null" class="cross">
      <line class="upright" :x1="x" :x2="x" :y1="top" :y2="bottom" />
      <line class="level" x1="0" :x2="right + 6" :y1="level" :y2="level" />
      <circle v-if="waiting" class="waiting" :cx="x" :cy="level" r="16" pathLength="1" :style="{ animationDuration: `${waiting}s` }" />
      <g v-if="value" class="price">
        <rect :x="right + 6" :y="level - 11" :width="labelWidth([value]) + 12" height="22" rx="6" />
        <text :x="right + 12" :y="level" dy="0.35em">{{ value }}</text>
      </g>
    </g>
  </Transition>
</template>

<style scoped>
.cross {
  pointer-events: none;
}

line {
  stroke: var(--remco-candlestick-chart-cross, color-mix(in srgb, currentcolor 60%, transparent));
}

.waiting {
  fill: none;
  stroke: currentcolor;
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-dasharray: 1 1;
  transform: rotate(-90deg);
  transform-box: fill-box;
  transform-origin: center;
  animation: fill-up linear both;
}

rect {
  fill: var(--remco-chart-tooltip-background, light-dark(#fff, #1f1f1f));
  stroke: light-dark(rgb(0 0 0 / 0.12), rgb(255 255 255 / 0.14));
}

text {
  fill: var(--remco-chart-tooltip-color, light-dark(#161616, #f5f5f5));
  font-weight: 500;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.cross-enter-active,
.cross-leave-active {
  transition: opacity 0.16s ease-out;
}

.cross-enter-from,
.cross-leave-to {
  opacity: 0;
}

@keyframes fill-up {
  from {
    stroke-dashoffset: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .waiting {
    animation: none;
  }
}
</style>
