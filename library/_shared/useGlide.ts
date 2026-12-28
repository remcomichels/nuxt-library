import { onBeforeUnmount, shallowRef, watch } from 'vue'
import type { ShallowRef } from 'vue'
import { useRaf } from './useRaf'
import { useReducedMotion } from './useReducedMotion'

/**
 * Numbers that follow `source` like a spring without bounce. A new target
 * halfway keeps the speed, so following a mouse never stutters. `null` means
 * nothing to follow; after that the first numbers are there at once.
 * `seconds` is the time until 95% of the distance is covered.
 */
export function useGlide(source: () => number[] | null, seconds: number): Readonly<ShallowRef<number[] | null>> {
  const current = shallowRef(source())
  const { add } = useRaf()
  const { reduced } = useReducedMotion()
  const pull = 4.74 / seconds
  let target = current.value
  let speeds: number[] = []
  let stop: (() => void) | undefined

  function finish(): void {
    stop?.()
    stop = undefined
    speeds = []
    current.value = target
  }

  function step(_time: number, deltaTime: number): void {
    if (!target || !current.value) return finish()
    const time = deltaTime / 1000
    const fade = Math.exp(-pull * time)
    let moving = false
    const next = current.value.map((value, i) => {
      const distance = value - target![i]!
      const push = (speeds[i] ?? 0) + pull * distance
      speeds[i] = ((speeds[i] ?? 0) - pull * push * time) * fade
      const left = (distance + push * time) * fade
      if (Math.abs(left) > 0.01 || Math.abs(speeds[i]!) > 0.5) moving = true
      return target![i]! + left
    })
    if (moving) current.value = next
    else finish()
  }

  watch(source, (next) => {
    if (next && target && next.length === target.length && next.every((value, i) => Object.is(value, target![i]))) return
    const jump = !next || !current.value || reduced.value || next.length !== current.value.length || ![...next, ...current.value].every(Number.isFinite)
    target = next
    if (jump) finish()
    else stop ??= add(step)
  }, { flush: 'sync' })
  watch(reduced, (isReduced) => { if (isReduced) finish() })
  onBeforeUnmount(() => stop?.())

  return current
}
