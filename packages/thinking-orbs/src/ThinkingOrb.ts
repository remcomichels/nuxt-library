// ─────────────────────────────────────────────────────────────────────────────
// <ThinkingOrb>
//
// A plain `defineComponent` + render function rather than a `.vue` SFC — the
// package ships no SFC compiler, no CSS, no build-tool assumptions, just
// compiled JS a bundler can tree-shake. `<canvas>` is styled inline
// (`display:block`, sized via the `size` prop) since the package has no
// stylesheet of its own to depend on.
// ─────────────────────────────────────────────────────────────────────────────

import type { PropType } from 'vue'
import { computed, defineComponent, h, ref } from 'vue'
import { orbStateLabel } from './engine'
import type { OrbModeOptions, OrbState } from './types'
import { useThinkingOrb } from './useThinkingOrb'

export const ThinkingOrb = defineComponent({
  name: 'ThinkingOrb',
  props: {
    /** Which of the 13 semantic states to draw. Default 'working'. */
    state: { type: String as PropType<OrbState>, default: 'working' },
    /** Logical (CSS pixel) size of the square canvas. Default 64. */
    size: { type: Number, default: 64 },
    /** Multiplies the mode's base rotation speed. Default 1. */
    speed: { type: Number, default: 1 },
    /** CSS colour (`#rrggbb` or `rgb()`/`rgba()`); omit/null for plain grayscale. */
    color: { type: String as PropType<string | null>, default: null },
    /** 'auto' follows the OS/browser colour scheme; 'light'/'dark' pin it. Default 'auto'. */
    theme: { type: String as PropType<'auto' | 'light' | 'dark'>, default: 'auto' },
    /** Multiplies dot/segment counts. Default 1. */
    dotDensity: { type: Number, default: 1 },
    /** Multiplies dot radius and line width. Default 1. */
    dotSize: { type: Number, default: 1 },
    /** Freezes the animation on its current frame without unmounting. Default false. */
    paused: { type: Boolean, default: false },
    /** Advanced per-mode overrides — see engine.ts's generator functions for the keys a given mode reads. */
    modeOptions: { type: Object as PropType<OrbModeOptions>, default: undefined },
    /** Overrides the default `aria-label` (derived from `state`, e.g. "Thinking…"). Pass '' to omit it entirely for decorative use next to visible text. */
    label: { type: String, default: undefined },
  },
  setup(props) {
    const canvasRef = ref<HTMLCanvasElement | null>(null)

    useThinkingOrb(canvasRef, {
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

    return () => h('canvas', {
      ref: canvasRef,
      role: 'img',
      'aria-label': ariaLabel.value,
      style: 'display:block',
    })
  },
})

export default ThinkingOrb
