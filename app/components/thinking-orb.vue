<template>
  <canvas
    ref="canvasEl"
    role="img"
    class="thinkingOrb"
    :aria-label="ariaLabel"
  />
</template>

<script setup lang="ts">
// Thin wrapper around useThinkingOrb — see that composable and
// utils/thinkingOrb.ts for what each prop actually does.
import type { OrbModeOptions, OrbState } from '~/types/thinkingOrb'

const props = withDefaults(defineProps<{
  /** Which of the 9 states to show — see ORB_STATES in utils/thinkingOrb.ts. */
  state?: OrbState
  /** Logical (CSS pixel) size of the square canvas. */
  size?: number
  /** Multiplies the mode's base rotation speed. */
  speed?: number
  /** CSS colour (`#rrggbb` or `rgb()`/`rgba()`); omit for plain grayscale. */
  color?: string | null
  theme?: 'auto' | 'light' | 'dark'
  /** Multiplies dot/segment counts — more/fewer particles, same shape. */
  dotDensity?: number
  /** Multiplies dot radius and line width. */
  dotSize?: number
  paused?: boolean
  /** Advanced per-mode overrides — see utils/thinkingOrb.ts. */
  modeOptions?: OrbModeOptions
  /** Overrides the default `aria-label` derived from `state`. */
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

const canvasEl = ref<HTMLCanvasElement | null>(null)

const ariaLabel = computed(() => props.label ?? orbStateLabel(props.state))

useThinkingOrb(canvasEl, {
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
</script>
