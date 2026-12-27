import { onBeforeUnmount, shallowRef, watch } from 'vue'
import type { ShallowRef } from 'vue'
import { useRaf } from './useRaf'
import { useReducedMotion } from './useReducedMotion'

/**
 * Numbers that glide to their new values when `source` changes, instead of
 * jumping. The first values are there at once, also on the server. New places in
 * a longer list start at their own value. NaN (no value) never glides.
 */
export function useSmooth(source: () => number[], seconds: () => number = () => 0.7): Readonly<ShallowRef<number[]>> {
  const current = shallowRef(source())
  const { add } = useRaf()
  const { reduced } = useReducedMotion()
  let target = current.value
  let from = current.value
  let progress = 1
  let stop: (() => void) | undefined

  function finish(): void {
    stop?.()
    stop = undefined
    progress = 1
    current.value = target
  }

  function step(_time: number, deltaTime: number): void {
    progress += deltaTime / 1000 / seconds()
    if (progress >= 1) return finish()
    const eased = 1 - (1 - progress) ** 3
    current.value = target.map((to, i) => {
      const start = from[i] ?? to
      return Number.isFinite(start) ? start + (to - start) * eased : to
    })
  }

  watch(source, (next) => {
    if (next.length === target.length && next.every((value, i) => Object.is(value, target[i]))) return
    target = next
    from = current.value
    if (reduced.value || !(seconds() > 0) || typeof window === 'undefined') return finish()
    progress = 0
    // The right length at once, so nothing reads a place that isn't there.
    current.value = next.map((to, i) => Number.isFinite(from[i] ?? to) ? from[i] ?? to : to)
    stop ??= add(step)
  }, { flush: 'sync' })
  watch(reduced, (isReduced) => { if (isReduced) finish() })
  onBeforeUnmount(() => stop?.())

  return current
}
