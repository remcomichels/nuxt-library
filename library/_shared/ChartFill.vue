<script setup lang="ts">
import { computed } from 'vue'
import { DITHER, ditherPath } from './chartExtras'

// A fill that isn't one flat colour. Goes inside <defs>; use it as fill="url(#id)".
// pattern: slanted stripes. dither: small squares that get fewer from `top` to `bottom`.
const props = withDefaults(defineProps<{
  id: string
  kind: 'pattern' | 'dither'
  color: string
  /** Where the mark starts and ends, in pixels. Only dither needs it. */
  top?: number
  bottom?: number
  /** How full dither is at the top and at the bottom, 0 to 1. */
  from?: number
  to?: number
}>(), { top: 0, bottom: 0, from: 0.8, to: 0.04 })

const height = computed(() => Math.max(DITHER, props.bottom - props.top))
</script>

<template>
  <pattern v-if="kind === 'pattern'" :id width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="7" height="7" :fill="color" fill-opacity="0.16" />
    <path d="M1.25,0V7" fill="none" :stroke="color" stroke-width="2.5" stroke-opacity="0.8" />
  </pattern>
  <pattern v-else :id x="0" :y="top" :width="DITHER * 4" :height patternUnits="userSpaceOnUse">
    <path :d="ditherPath(height, from, to)" :fill="color" shape-rendering="crispEdges" />
  </pattern>
</template>
