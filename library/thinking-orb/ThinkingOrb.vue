<script setup lang="ts">
import { computed, ref } from 'vue'
import { orbStateLabel } from './engine'
import type { OrbModeOptions, OrbState } from './types'
import { useThinkingOrb } from './useThinkingOrb'

const props = withDefaults(defineProps<{
  state?: OrbState
  /** Width and height in px. */
  size?: number
  speed?: number
  /** `#rrggbb` or `rgb()`; empty draws grayscale. */
  color?: string | null
  /** 'auto' follows the visitor's light or dark setting. */
  theme?: 'auto' | 'light' | 'dark'
  dotDensity?: number
  dotSize?: number
  paused?: boolean
  /** Per-state fine-tuning; the generators in engine.ts show which keys each state reads. */
  modeOptions?: OrbModeOptions
  /** Screen reader text. Defaults to the state, such as "Thinking…"; '' when there is visible text next to it. */
  label?: string
}>(), {
  state: 'working',
  size: 64,
  speed: 1,
  color: null,
  theme: 'auto',
  dotDensity: 1,
  dotSize: 1,
  paused: false,
  modeOptions: undefined,
  label: undefined,
})

const canvas = ref<HTMLCanvasElement | null>(null)

useThinkingOrb(canvas, {
  state: () => props.state,
  size: () => props.size,
  speed: () => props.speed,
  color: () => props.color,
  theme: () => props.theme,
  dotDensity: () => props.dotDensity,
  dotSize: () => props.dotSize,
  paused: () => props.paused,
  modeOptions: () => props.modeOptions,
})

const ariaLabel = computed(() => props.label ?? orbStateLabel(props.state))
</script>

<template>
  <canvas
    ref="canvas"
    class="remco-thinking-orb"
    :style="{ width: `${size}px`, height: `${size}px` }"
    :role="ariaLabel ? 'img' : undefined"
    :aria-label="ariaLabel || undefined"
    :aria-hidden="ariaLabel ? undefined : true"
  />
</template>

<style scoped>
.remco-thinking-orb {
  display: block;
}
</style>
