<script setup lang="ts">
import { computed } from 'vue'
import { useGlide } from '../_shared/useGlide'
import { textWidth } from './violins'

// The line that follows the pointer over a violin, with its value on the scale.
// Its own component, so the violins aren't drawn again while it glides.
const props = defineProps<{
  /** Its place along the scale, and from where to where it crosses the violin. In pixels. */
  at: { along: number, from: number, to: number } | null
  horizontal: boolean
  /** Where the scale is: the left side or the bottom of the plot. */
  edge: number
  width: number
  /** The text for a place along the scale. */
  textAt: (along: number) => string
}>()

const glide = useGlide(() => props.at && [props.at.along, props.at.from, props.at.to], 0.18)
const line = computed(() => {
  if (!glide.value) return null
  const [along, from, to] = glide.value as [number, number, number]
  const text = props.textAt(along)
  const wide = textWidth(text) + 16
  const middle = props.horizontal ? Math.max(wide / 2, Math.min(props.width - wide / 2, along)) : Math.max(wide / 2, props.edge - 4 - wide / 2)
  return {
    text, wide, x: middle, y: props.horizontal ? props.edge + 18 : along,
    lead: props.horizontal ? { x1: along, x2: along, y1: to, y2: props.edge } : { x1: props.edge, x2: from, y1: along, y2: along },
    across: props.horizontal ? { x1: along, x2: along, y1: from, y2: to } : { x1: from, x2: to, y1: along, y2: along },
  }
})
</script>

<template>
  <Transition name="pointer">
    <g v-if="line" class="pointer">
      <line class="lead" v-bind="line.lead" />
      <line class="across" v-bind="line.across" />
      <rect :x="line.x - line.wide / 2" :y="line.y - 11" :width="line.wide" height="22" rx="11" />
      <text :x="line.x" :y="line.y" dy="0.35em" text-anchor="middle">{{ line.text }}</text>
    </g>
  </Transition>
</template>

<style scoped>
.pointer {
  pointer-events: none;
}

.lead {
  stroke: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
  stroke-dasharray: 2 4;
}

.across {
  stroke: currentcolor;
  stroke-width: 1.5;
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

.pointer-enter-active,
.pointer-leave-active {
  transition: opacity 0.16s ease-out;
}

.pointer-enter-from,
.pointer-leave-to {
  opacity: 0;
}
</style>
