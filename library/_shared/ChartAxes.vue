<script setup lang="ts">
import { computed } from 'vue'
import { labelWidth, nameOnAxis } from './chart'
import type { ChartTick, ChartTip } from './chart'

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
  /** Which labels get a grid line. */
  grid?: 'x' | 'y' | 'both' | 'none'
  /** Where the stronger line is, such as the place of zero. */
  baseline?: number
  /** The active point. ChartHover shows its name on the x axis, so the labels below it make room. */
  tip?: ChartTip | null
  /** The width of the whole chart. Only needed with `tip`. */
  width?: number
}>(), { x: () => [], y: () => [], grid: 'y', baseline: undefined, tip: null, width: 0 })

const covered = computed(() => {
  if (!props.tip?.title) return []
  const name = nameOnAxis(props.tip.title, props.tip.x, props.width)
  return props.x.map(tick => Math.abs(tick.at - name.x) < (name.wide + labelWidth([tick.label])) / 2 + 2)
})
</script>

<template>
  <g class="remco-chart-axes" aria-hidden="true">
    <template v-if="grid === 'y' || grid === 'both'">
      <line v-for="tick in y" :key="`y${tick.at}`" class="grid" :x1="left" :x2="right" :y1="tick.at" :y2="tick.at" />
    </template>
    <template v-if="grid === 'x' || grid === 'both'">
      <line v-for="tick in x" :key="`x${tick.at}`" class="grid" :x1="tick.at" :x2="tick.at" :y1="top" :y2="bottom" />
    </template>
    <line v-if="baseline !== undefined" class="baseline" :x1="left" :x2="right" :y1="baseline" :y2="baseline" />
    <text v-for="tick in y" :key="`yl${tick.at}`" :x="left - 10" :y="tick.at" dy="0.35em" text-anchor="end">{{ tick.label }}</text>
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
