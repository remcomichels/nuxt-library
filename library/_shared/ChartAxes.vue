<script setup lang="ts">
import { computed, useId } from 'vue'
import { labelWidth, nameOnAxis } from './chart'
import type { ChartGridLines, ChartTick, ChartTip } from './chart'

// Grid lines and labels. Goes inside a chart's <svg>, before the marks.
const props = withDefaults(defineProps<{
  /** The edges of the plot, in pixels. */
  left: number
  right: number
  top: number
  bottom: number
  /** Labels below the plot. */
  x?: ChartTick[]
  /** Labels to the left of the plot. */
  y?: ChartTick[]
  /** Labels to the right of the plot, for a second scale. */
  yRight?: ChartTick[]
  lines?: ChartGridLines
  /** Which labels get a grid line. */
  grid?: 'x' | 'y' | 'both' | 'none'
  /** Where the stronger line is, such as the place of zero. */
  baseline?: number
  /** The active point. ChartHover shows its name on the x axis, so the labels below it make room. */
  tip?: ChartTip | null
  /** The width of the whole chart. Only needed with `tip`. */
  width?: number
}>(), { x: () => [], y: () => [], yRight: () => [], lines: 'solid', grid: 'y', baseline: undefined, tip: null, width: 0 })

const id = useId()
const covered = computed(() => {
  if (!props.tip?.title) return []
  const name = nameOnAxis(props.tip.title, props.tip.x, props.width)
  return props.x.map(tick => Math.abs(tick.at - name.x) < (name.wide + labelWidth([tick.label])) / 2 + 2)
})
</script>

<template>
  <g class="remco-chart-axes" :class="`is-${lines}`" aria-hidden="true">
    <defs v-if="lines === 'faded'">
      <linearGradient :id gradientUnits="userSpaceOnUse" :x1="left" :x2="right" y1="0" y2="0">
        <stop offset="0" stop-color="#fff" stop-opacity="0" />
        <stop offset="0.18" stop-color="#fff" />
        <stop offset="0.82" stop-color="#fff" />
        <stop offset="1" stop-color="#fff" stop-opacity="0" />
      </linearGradient>
      <mask :id="`${id}-mask`" maskUnits="userSpaceOnUse" :x="left" :y="top - 2" :width="Math.max(0, right - left)" :height="Math.max(0, bottom - top) + 4">
        <rect :x="left" :y="top - 2" :width="Math.max(0, right - left)" :height="Math.max(0, bottom - top) + 4" :fill="`url(#${id})`" />
      </mask>
    </defs>
    <g :mask="lines === 'faded' ? `url(#${id}-mask)` : undefined">
      <template v-if="grid === 'y' || grid === 'both'">
        <line v-for="tick in y" :key="`y${tick.at}`" class="grid" :x1="left" :x2="right" :y1="tick.at" :y2="tick.at" />
      </template>
      <template v-if="grid === 'x' || grid === 'both'">
        <line v-for="tick in x" :key="`x${tick.at}`" class="grid" :x1="tick.at" :x2="tick.at" :y1="top" :y2="bottom" />
      </template>
    </g>
    <line v-if="baseline !== undefined" class="baseline" :x1="left" :x2="right" :y1="baseline" :y2="baseline" />
    <text v-for="tick in y" :key="`yl${tick.at}`" :x="left - 10" :y="tick.at" dy="0.35em" text-anchor="end">{{ tick.label }}</text>
    <text v-for="tick in yRight" :key="`yr${tick.at}`" :x="right + 10" :y="tick.at" dy="0.35em">{{ tick.label }}</text>
    <text v-for="(tick, i) in x" :key="`xl${tick.at}`" :class="{ 'is-covered': covered[i] }" :x="tick.at" :y="bottom + 22" text-anchor="middle">{{ tick.label }}</text>
  </g>
</template>

<style scoped>
.grid,
.baseline {
  stroke: var(--remco-chart-grid, color-mix(in srgb, currentcolor 14%, transparent));
  stroke-width: 1;
  shape-rendering: crispedges;
}

.is-dashed .grid {
  stroke-dasharray: 3 5;
}

.baseline {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
}

text {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  transition: opacity 0.16s ease;
}

.is-covered {
  opacity: 0;
}
</style>
