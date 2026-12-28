// ─────────────────────────────────────────────────────────────────────────────
// useThinkingOrb
//
// Vue wiring around the pure engine.ts: owns its own requestAnimationFrame
// loop, sizes/scales the canvas for devicePixelRatio, resolves `theme:
// 'auto'` via the CSS color-scheme of the page, respects prefers-reduced-motion
// (paints one still frame instead of animating), and pauses drawing while
// the canvas is off-screen, the document is hidden, or `paused` is set.
// ─────────────────────────────────────────────────────────────────────────────

import type { MaybeRefOrGetter, Ref } from 'vue'
import { onScopeDispose, toValue, watch } from 'vue'
import { isDark, onColorScheme } from '../_shared/colorScheme'
import { drawOrbFrame } from './engine'
import type { OrbModeOptions, OrbState } from './types'

export interface UseThinkingOrbOptions {
  /** Which of the 13 states to draw. Default 'working'. */
  state?: MaybeRefOrGetter<OrbState>
  /** Logical (CSS pixel) size of the square canvas. Default 64. */
  size?: MaybeRefOrGetter<number>
  /** Multiplies the mode's base rotation speed. Default 1. */
  speed?: MaybeRefOrGetter<number>
  /** CSS colour (`#rrggbb` or `rgb()`/`rgba()`); omit/null for plain grayscale. */
  color?: MaybeRefOrGetter<string | null | undefined>
  /** 'auto' follows the CSS color-scheme of the page; 'light'/'dark' pin it. Default 'auto'. */
  theme?: MaybeRefOrGetter<'auto' | 'light' | 'dark'>
  /** Multiplies dot/segment counts. Default 1. */
  dotDensity?: MaybeRefOrGetter<number>
  /** Multiplies dot radius and line width. Default 1. */
  dotSize?: MaybeRefOrGetter<number>
  /** Stops the animation loop — freezes on whatever frame was last drawn — without tearing anything down. Default false. */
  paused?: MaybeRefOrGetter<boolean>
  /** Advanced per-mode overrides — see engine.ts's generator functions for the keys a given mode reads. */
  modeOptions?: MaybeRefOrGetter<OrbModeOptions | undefined>
}

/**
 * Draws an animated thinking-orb into `canvasRef`. Call this from a
 * component's `setup()` — it starts as soon as the ref resolves to a
 * `<canvas>` element and cleans up automatically via `onScopeDispose`, so no
 * manual teardown is needed as long as it's called inside an active
 * component/effect scope.
 */
export function useThinkingOrb(canvasRef: Ref<HTMLCanvasElement | null | undefined>, options: UseThinkingOrbOptions = {}): void {
  let ctx: CanvasRenderingContext2D | null = null
  let rafId: number | null = null
  let startTime: number | null = null
  // Two seconds in, every motion has taken shape: a good first or only frame.
  let lastTime = 2
  let dpr = 1
  let isIntersecting = true
  let isDocumentVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden'

  const reducedMotionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  let dark = true
  const intersectionObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1]
        isIntersecting = entry ? entry.isIntersecting : true
        sync()
      })
    : null

  function resolveDark(): boolean {
    const theme = toValue(options.theme) ?? 'auto'
    if (theme === 'dark') return true
    if (theme === 'light') return false
    return dark
  }

  function shouldAnimate(): boolean {
    if (toValue(options.paused)) return false
    if (reducedMotionQuery?.matches) return false
    if (!isIntersecting) return false
    if (!isDocumentVisible) return false
    return true
  }

  function resizeIfNeeded(canvas: HTMLCanvasElement): void {
    const size = toValue(options.size) ?? 64
    dpr = typeof window === 'undefined' ? 1 : (window.devicePixelRatio || 1)
    const pixelSize = Math.max(1, Math.round(size * dpr))
    if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
      canvas.width = pixelSize
      canvas.height = pixelSize
    }
    canvas.style.width = `${size}px`
    canvas.style.height = `${size}px`
  }

  function paint(time: number): void {
    const canvas = canvasRef.value
    if (!canvas) return
    if (!ctx) ctx = canvas.getContext('2d')
    if (!ctx) return
    resizeIfNeeded(canvas)
    // The engine draws in logical (CSS pixel) coordinates; this transform
    // maps those onto the device-pixel-sized backing store above.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawOrbFrame(ctx, {
      state: toValue(options.state) ?? 'working',
      size: toValue(options.size) ?? 64,
      time,
      speed: toValue(options.speed) ?? 1,
      dark: resolveDark(),
      color: toValue(options.color),
      dotDensity: toValue(options.dotDensity) ?? 1,
      dotSize: toValue(options.dotSize) ?? 1,
      modeOptions: toValue(options.modeOptions),
    })
  }

  function frame(now: number): void {
    rafId = null
    if (!shouldAnimate()) return
    // Goes on from where it was drawn last, also after a pause.
    if (startTime == null) startTime = now - lastTime * 1000
    lastTime = (now - startTime) / 1000
    paint(lastTime)
    schedule()
  }

  function schedule(): void {
    if (rafId != null) return
    if (typeof requestAnimationFrame !== 'function') return
    rafId = requestAnimationFrame(frame)
  }

  function stop(): void {
    if (rafId != null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
    startTime = null
  }

  /** Paused or with reduced motion there is still an orb to see, in its current colours. */
  function paintStillFrame(): void {
    paint(lastTime)
  }

  function sync(): void {
    stop()
    if (shouldAnimate()) {
      schedule()
    } else {
      paintStillFrame()
    }
  }

  watch(
    () => [
      toValue(options.state),
      toValue(options.size),
      toValue(options.speed),
      toValue(options.color),
      toValue(options.theme),
      toValue(options.dotDensity),
      toValue(options.dotSize),
      toValue(options.paused),
      toValue(options.modeOptions),
    ],
    sync,
    { deep: true },
  )

  watch(canvasRef, (canvas, previousCanvas) => {
    if (previousCanvas && intersectionObserver) intersectionObserver.unobserve(previousCanvas)
    ctx = null
    startTime = null
    if (!canvas) {
      stop()
      return
    }
    dark = isDark(canvas)
    if (intersectionObserver) intersectionObserver.observe(canvas)
    sync()
  }, { immediate: true })

  function handleReducedMotionChange(): void { sync() }
  function handleColorSchemeChange(): void {
    if (canvasRef.value) dark = isDark(canvasRef.value)
    if ((toValue(options.theme) ?? 'auto') === 'auto' && !shouldAnimate()) paintStillFrame()
  }
  function handleVisibilityChange(): void {
    isDocumentVisible = typeof document === 'undefined' || document.visibilityState !== 'hidden'
    sync()
  }

  reducedMotionQuery?.addEventListener('change', handleReducedMotionChange)
  const stopColorScheme = typeof document === 'undefined' ? undefined : onColorScheme(handleColorSchemeChange)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handleVisibilityChange)

  onScopeDispose(() => {
    stop()
    reducedMotionQuery?.removeEventListener('change', handleReducedMotionChange)
    stopColorScheme?.()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handleVisibilityChange)
    intersectionObserver?.disconnect()
  })
}
