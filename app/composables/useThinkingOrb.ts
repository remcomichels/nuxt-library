import { onMounted, onUnmounted, watch, toValue, type Ref, type MaybeRefOrGetter } from 'vue'
import type { OrbModeOptions, OrbState } from '~/types/thinkingOrb'

// ─────────────────────────────────────────────────────────────────────────────
// useThinkingOrb
//
// Drives a <canvas> with the thinking-orb particle-sphere loader (drawing
// engine lives in utils/thinkingOrb.ts — see that file for the thirteen modes and
// what each option does). Rides the shared rAF loop, pauses itself when the
// canvas is off-screen or the tab is hidden, and — per the reduced-motion
// contract — paints a single static frame instead of animating rather than
// hiding anything.
//
// Every option accepts a plain value, a ref, or a getter (`toValue` reads
// whichever was passed), so a consuming component can just forward reactive
// props straight through without wrapping them itself.
// ─────────────────────────────────────────────────────────────────────────────

export interface UseThinkingOrbOptions {
  state?: MaybeRefOrGetter<OrbState>
  /** Logical (CSS pixel) size of the square canvas. Default 64. */
  size?: MaybeRefOrGetter<number>
  /** Multiplies the mode's base rotation speed. Default 1. */
  speed?: MaybeRefOrGetter<number>
  /** CSS colour (`#rrggbb` or `rgb()`/`rgba()`); omit/null for plain grayscale. */
  color?: MaybeRefOrGetter<string | null | undefined>
  /** 'auto' follows the OS colour-scheme preference. Default 'auto'. */
  theme?: MaybeRefOrGetter<'auto' | 'light' | 'dark'>
  /** Multiplies dot/segment counts. Default 1. */
  dotDensity?: MaybeRefOrGetter<number>
  /** Multiplies dot radius and line width. Default 1. */
  dotSize?: MaybeRefOrGetter<number>
  /** Freezes the current frame without tearing down the canvas. Default false. */
  paused?: MaybeRefOrGetter<boolean>
  /** Advanced per-mode overrides — see utils/thinkingOrb.ts. */
  modeOptions?: MaybeRefOrGetter<OrbModeOptions | undefined>
}

interface UseThinkingOrbReturn {
  /** Tear down: leave the shared loop and drop the canvas context. Idempotent. Also called automatically on unmount. */
  destroy: () => void
}

/**
 * Wires a `<canvas ref>` up to the thinking-orb engine. Self-contained: sizes
 * the canvas (devicePixelRatio-aware, capped at 2x), starts/stops itself with
 * visibility, and cleans up on unmount — a consumer just needs to pass a
 * template ref and read/pass reactive props for the rest.
 *
 * @param canvasEl  Ref to the `<canvas>` element to draw into.
 * @param options   See UseThinkingOrbOptions. All optional; every field
 *                  accepts a value, ref, or getter.
 */
export function useThinkingOrb(
  canvasEl: Ref<HTMLCanvasElement | null>,
  options: UseThinkingOrbOptions = {},
): UseThinkingOrbReturn {
  const { reduced } = useReducedMotion()
  const { add, remove } = useRaf()

  const isVisible = useElementVisibility(canvasEl)
  const documentVisible = useDocumentVisibility()
  const preferredScheme = usePreferredColorScheme()

  let ctx: CanvasRenderingContext2D | null = null
  let dpr = 1
  let running = false
  let startTime = 0
  let destroyed = false

  function resolveDark(): boolean {
    const theme = toValue(options.theme) ?? 'auto'
    if (theme === 'dark') return true
    if (theme === 'light') return false
    return preferredScheme.value === 'dark'
  }

  function resizeCanvas(): void {
    const canvas = canvasEl.value
    if (!canvas) return
    const size = Math.max(1, toValue(options.size) ?? 64)
    dpr = Math.min(2, (typeof devicePixelRatio !== 'undefined' && devicePixelRatio) || 1)
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    canvas.style.width = `${size}px`
    canvas.style.height = `${size}px`
    ctx = canvas.getContext('2d')
  }

  function renderFrame(elapsedSeconds: number): void {
    if (!ctx) return
    const size = Math.max(1, toValue(options.size) ?? 64)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawOrbFrame(ctx, {
      state: toValue(options.state) ?? 'working',
      size,
      time: elapsedSeconds,
      speed: toValue(options.speed) ?? 1,
      dark: resolveDark(),
      color: toValue(options.color) ?? null,
      dotDensity: toValue(options.dotDensity) ?? 1,
      dotSize: toValue(options.dotSize) ?? 1,
      modeOptions: toValue(options.modeOptions),
    })
  }

  function tick(): void {
    renderFrame((performance.now() - startTime) / 1000)
  }

  function shouldRun(): boolean {
    return !destroyed && !toValue(options.paused) && isVisible.value && documentVisible.value !== 'hidden'
  }

  function start(): void {
    if (running || !ctx) return
    running = true
    add(tick)
  }

  function stop(): void {
    if (!running) return
    running = false
    remove(tick)
  }

  // Reduced motion: draw one settled-looking frame and never touch the loop —
  // still shows the orb, just doesn't move it.
  function syncRunning(): void {
    if (reduced.value) {
      stop()
      renderFrame(2)
      return
    }
    if (shouldRun()) start()
    else stop()
  }

  onMounted(() => {
    resizeCanvas()
    startTime = performance.now()
    syncRunning()
  })

  watch(() => toValue(options.size), resizeCanvas)
  watch([isVisible, documentVisible, reduced, () => toValue(options.paused)], syncRunning)

  function destroy(): void {
    destroyed = true
    stop()
  }
  onUnmounted(destroy)

  return { destroy }
}


/*
──────────────────────────────────────────────────────────────────────
HOW TO USE IN A VUE FILE
──────────────────────────────────────────────────────────────────────

Prefer the ready-made <NuxtThinkingOrb> component (components/thinking-orb.vue)
for normal use. Reach for this composable directly only when you need a
custom template around the canvas (e.g. drawing into an existing canvas that
isn't this component's own).

<script setup lang="ts">
const canvasEl = ref<HTMLCanvasElement | null>(null)
useThinkingOrb(canvasEl, { state: 'solving', size: 48 })
</script>

<template>
  <canvas ref="canvasEl" />
</template>
──────────────────────────────────────────────────────────────────────
*/
