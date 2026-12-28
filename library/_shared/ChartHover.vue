<script setup lang="ts">
import { computed, inject, useId } from 'vue'
import { curveAt, MARKER, nameOnAxis } from './chart'
import type { ChartCurve, ChartPoint } from './chart'
import { useGlide } from './useGlide'

// What follows the mouse in a chart with lines: the crosshair, a dot on every
// line, the bright part of the lines and the name of the point on the x axis.
// Its own component, so the rest of the chart isn't drawn again while it glides.
const props = withDefaults(defineProps<{
  top: number
  bottom: number
  /** The width of the whole chart. */
  width: number
  /** The name of the active point. */
  label?: string
  /** The lines to put a dot on. `d` draws the part around the dot again, bright. `heightAt` is for a line that isn't made of `points`. */
  lines: Array<{ points: ChartPoint[], color: string, d?: string, mask?: string, dot?: boolean, dimmed?: boolean, heightAt?: (x: number) => number }>
  curve?: ChartCurve
  /** The vertical line. */
  cross?: boolean
  /** The width of a band behind the point, instead of the crosshair. */
  band?: number
  /** How far the bright part reaches to both sides. */
  reach?: number
}>(), { label: '', curve: 'smooth', cross: true, band: 0, reach: 40 })

const id = useId()
const marker = inject(MARKER, undefined)
const glide = useGlide(() => typeof marker?.value === 'number' ? [marker.value] : null, 0.34)
const at = computed(() => glide.value?.[0] ?? null)
const dots = computed(() => at.value === null
  ? []
  : props.lines.flatMap((line, i) => {
      const y = line.dot === false ? Number.NaN : line.heightAt?.(at.value!) ?? curveAt(line.points, at.value!, props.curve)
      return Number.isFinite(y) ? [{ ...line, i, y }] : []
    }))
const name = computed(() => props.label && at.value !== null ? nameOnAxis(props.label, at.value, props.width) : null)
</script>

<template>
  <Transition name="hover">
    <g v-if="at !== null" class="hover">
      <defs>
        <linearGradient :id="`${id}-cross`" gradientUnits="userSpaceOnUse" x1="0" x2="0" :y1="top" :y2="bottom">
          <stop offset="0" stop-color="currentcolor" stop-opacity="0" />
          <stop offset="0.15" stop-color="currentcolor" stop-opacity="0.5" />
          <stop offset="1" stop-color="currentcolor" stop-opacity="0.5" />
        </linearGradient>
        <clipPath :id="`${id}-near`"><rect :x="at - reach" :y="top - 20" :width="reach * 2" :height="Math.max(0, bottom - top) + 40" /></clipPath>
      </defs>
      <rect v-if="band" class="band" :x="at - band / 2" :y="top" :width="band" :height="Math.max(0, bottom - top)" :rx="Math.min(4, band / 4)" />
      <line v-else-if="cross" :x1="at" :x2="at" :y1="top" :y2="bottom" :stroke="`url(#${id}-cross)`" />
      <g :clip-path="`url(#${id}-near)`">
        <template v-for="(line, i) in lines" :key="i">
          <path v-if="line.d && !line.dimmed" class="bright" :d="line.d" :stroke="line.color" :mask="line.mask" />
        </template>
      </g>
      <g v-for="dot in dots" :key="dot.i" class="point" :class="{ 'is-dimmed': dot.dimmed }">
        <circle class="halo" :cx="at" :cy="dot.y" r="12" :fill="dot.color" />
        <circle class="dot" :cx="at" :cy="dot.y" r="5" :fill="dot.color" />
      </g>
      <g v-if="name" class="name">
        <rect :x="name.x - name.wide / 2" :y="bottom + 6" :width="name.wide" height="24" rx="12" />
        <text :x="name.x" :y="bottom + 18" dy="0.35em" text-anchor="middle">{{ name.text }}</text>
      </g>
    </g>
  </Transition>
</template>

<style scoped>
.hover {
  pointer-events: none;
}

.band {
  fill: currentcolor;
  fill-opacity: 0.07;
}

.bright {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.point {
  transition: opacity 0.2s ease;
}

.point.is-dimmed {
  opacity: 0.2;
}

.halo {
  fill-opacity: 0.28;
  transform-box: fill-box;
  transform-origin: center;
  animation: grow 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.dot {
  stroke: var(--remco-chart-surface, Canvas);
  stroke-width: 2;
}

.name rect {
  fill: var(--remco-chart-tooltip-background, light-dark(#fff, #1f1f1f));
  stroke: light-dark(rgb(0 0 0 / 0.12), rgb(255 255 255 / 0.14));
}

.name text {
  fill: var(--remco-chart-tooltip-color, light-dark(#161616, #f5f5f5));
  font-weight: 500;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.hover-enter-active,
.hover-leave-active {
  transition: opacity 0.16s ease-out;
}

.hover-enter-from,
.hover-leave-to {
  opacity: 0;
}

@keyframes grow {
  from {
    transform: scale(0.3);
  }
}

@media (prefers-reduced-motion: reduce) {
  .halo {
    animation: none;
  }
}
</style>
