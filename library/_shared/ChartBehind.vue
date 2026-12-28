<script setup lang="ts">
import { computed, useId } from 'vue'
import { labelWidth } from './chart'
import { placeBand } from './chartExtras'
import type { ChartBackground, ChartBand, ChartPlace } from './chartExtras'

// What a chart can have behind its marks: a pattern over the whole plot, and
// bands that mark a range. Goes inside a chart's <svg>, before ChartAxes.
const props = withDefaults(defineProps<{
  /** The edges of the plot, in pixels. */
  left: number
  right: number
  top: number
  bottom: number
  background?: ChartBackground
  bands?: ChartBand[]
  /** Names on the left and values below. */
  horizontal?: boolean
  /** The place of a value along its axis. */
  toY: (value: number) => number
  /** The place of a name along its axis. */
  xOf: ChartPlace
}>(), { background: 'none', bands: () => [] })

const id = useId()
const wide = computed(() => Math.max(0, props.right - props.left))
const tall = computed(() => Math.max(0, props.bottom - props.top))
const placed = computed(() => props.bands.flatMap((band, i) => {
  const place = placeBand(band, props, props.toY, props.xOf, props.horizontal)
  if (!place) return []
  const [width, height] = [place.right - place.left, place.bottom - place.top]
  const fits = band.label && labelWidth([band.label]) + 16 <= width && height >= 20
  return [{ i, x: place.left, y: place.top, width, height, onX: (band.axis === 'x') !== props.horizontal, color: band.color ?? 'currentcolor', pattern: band.pattern, label: fits ? band.label : '' }]
}))
</script>

<template>
  <g class="behind" aria-hidden="true">
    <defs v-if="background !== 'none' || placed.some(band => band.pattern)">
      <pattern v-if="background === 'dots'" :id="`${id}-back`" width="14" height="14" patternUnits="userSpaceOnUse"><circle class="mark" cx="7" cy="7" r="1" /></pattern>
      <pattern v-else-if="background === 'squares'" :id="`${id}-back`" width="20" height="20" patternUnits="userSpaceOnUse"><path class="stroke" d="M0,0.5H20M0.5,0V20" /></pattern>
      <pattern v-else-if="background === 'lines'" :id="`${id}-back`" width="8" height="8" patternUnits="userSpaceOnUse"><path class="stroke" d="M0.5,0V8" /></pattern>
      <pattern v-else-if="background === 'hatch'" :id="`${id}-back`" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="stroke" d="M0.5,0V9" /></pattern>
      <template v-if="background !== 'none'">
        <radialGradient :id="`${id}-fade`"><stop offset="0.35" stop-color="#fff" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></radialGradient>
        <mask :id="`${id}-mask`" maskUnits="userSpaceOnUse" :x="left" :y="top" :width="wide" :height="tall">
          <!-- A little larger than the plot, so only the corners are empty. -->
          <rect :x="left - wide * 0.15" :y="top - tall * 0.15" :width="wide * 1.3" :height="tall * 1.3" :fill="`url(#${id}-fade)`" />
        </mask>
      </template>
      <pattern v-for="band in placed.filter(one => one.pattern)" :id="`${id}-band-${band.i}`" :key="band.i" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0.75,0V7" fill="none" :stroke="band.color" stroke-width="1.5" stroke-opacity="0.35" />
      </pattern>
    </defs>
    <rect v-if="background !== 'none'" class="background" :x="left" :y="top" :width="wide" :height="tall" :fill="`url(#${id}-back)`" :mask="`url(#${id}-mask)`" />
    <g v-for="band in placed" :key="band.i" class="band">
      <rect :x="band.x" :y="band.y" :width="band.width" :height="band.height" :fill="band.color" :fill-opacity="band.pattern ? 0.04 : 0.1" />
      <rect v-if="band.pattern" :x="band.x" :y="band.y" :width="band.width" :height="band.height" :fill="`url(#${id}-band-${band.i})`" />
      <path
        fill="none" :stroke="band.color" stroke-opacity="0.45" stroke-dasharray="3 4"
        :d="band.onX ? `M${band.x},${band.y}v${band.height}M${band.x + band.width},${band.y}v${band.height}` : `M${band.x},${band.y}h${band.width}M${band.x},${band.y + band.height}h${band.width}`"
      />
      <text v-if="band.label" :x="band.x + 8" :y="band.y + 14" dy="0.2em">{{ band.label }}</text>
    </g>
  </g>
</template>

<style scoped>
.mark {
  fill: var(--remco-chart-pattern, color-mix(in srgb, currentcolor 30%, transparent));
}

.stroke {
  fill: none;
  stroke: var(--remco-chart-pattern, color-mix(in srgb, currentcolor 30%, transparent));
  stroke-opacity: 0.5;
}

text {
  fill: var(--remco-chart-muted, color-mix(in srgb, currentcolor 66%, transparent));
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 3;
  stroke-linejoin: round;
  paint-order: stroke;
  font-size: 12px;
}
</style>
