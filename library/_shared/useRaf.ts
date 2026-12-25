// One requestAnimationFrame loop shared by every component that needs it. It
// only runs while something is subscribed.

/** time: seconds since the loop started. deltaTime: ms since the previous frame, at most 50. */
export type RafCallback = (time: number, deltaTime: number) => void

const subscribers = new Set<RafCallback>()
let frameId = 0
let start: number | undefined
let previous = 0

function tick(now: number): void {
  frameId = 0
  start ??= now
  // Capped, so returning to a background tab doesn't cause one huge jump.
  const deltaTime = previous === 0 && now === start ? 0 : Math.min(50, now - previous)
  previous = now
  const time = (now - start) / 1000
  for (const callback of [...subscribers]) callback(time, deltaTime)
  if (subscribers.size > 0 && frameId === 0) frameId = requestAnimationFrame(tick)
}

function remove(callback: RafCallback): void {
  if (!subscribers.delete(callback) || subscribers.size > 0) return
  cancelAnimationFrame(frameId)
  frameId = 0
  start = undefined
  previous = 0
}

/** `add` returns the function that unsubscribes; call it in `onBeforeUnmount`. */
export function useRaf(): { add: (callback: RafCallback) => () => void } {
  return {
    add(callback) {
      if (typeof requestAnimationFrame !== 'function') return () => {}
      subscribers.add(callback)
      if (frameId === 0) frameId = requestAnimationFrame(tick)
      return () => remove(callback)
    },
  }
}
