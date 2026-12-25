<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Degrees the card leans when the pointer is at its edge. */
  max?: number
  /** Distance to the viewer in px. Smaller is a stronger 3D effect. */
  perspective?: number
  /** Size of the card while the pointer is on it. */
  scale?: number
  /** Seconds the card needs to catch up with the pointer. 0 follows it exactly. */
  smoothing?: number
  /** Strength of the light that follows the pointer, from 0 to 1. */
  glare?: number
}>(), {
  max: 12,
  perspective: 1000,
  scale: 1.02,
  smoothing: 0.3,
  glare: 0.2,
})

const wrapper = ref<HTMLElement | null>(null)
const card = ref<HTMLElement | null>(null)
const clip = ref<HTMLElement | null>(null)
const light = ref<HTMLElement | null>(null)

const { add } = useRaf()
const { reduced } = useReducedMotion()

// x and y run from -1 (left, top) to 1 (right, bottom). `lift` is 1 while the
// pointer is on the card. `current` is what you see, `target` is where it goes.
const target = { x: 0, y: 0, lift: 0 }
const current = { x: 0, y: 0, lift: 0 }
let size = { width: 0, height: 0 }
let stopLoop: (() => void) | undefined

function draw(): void {
  if (!card.value) return
  const { x, y, lift } = current
  card.value.style.transform = `rotateX(${(-y * props.max).toFixed(3)}deg) `
    + `rotateY(${(x * props.max).toFixed(3)}deg) scale(${(1 + (props.scale - 1) * lift).toFixed(4)})`
  if (light.value) {
    const left = (x + 1) / 2 * size.width
    const top = (y + 1) / 2 * size.height
    light.value.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(-50%, -50%)`
    light.value.style.opacity = (lift * props.glare).toFixed(3)
  }
}

function tick(_time: number, deltaTime: number): void {
  // After `smoothing` seconds, 95% of the distance is covered at any frame rate.
  const step = props.smoothing > 0 ? 1 - Math.exp(-3 * deltaTime / (props.smoothing * 1000)) : 1
  let moving = false
  for (const key of ['x', 'y', 'lift'] as const) {
    current[key] += (target[key] - current[key]) * step
    if (Math.abs(target[key] - current[key]) > 0.001) moving = true
    else current[key] = target[key]
  }
  draw()
  if (!moving) stop()
}

function start(): void {
  if (stopLoop) return
  if (card.value) card.value.style.willChange = 'transform'
  stopLoop = add(tick)
}

function stop(): void {
  stopLoop?.()
  stopLoop = undefined
  if (!card.value) return
  card.value.style.willChange = ''
  if (current.lift === 0) card.value.style.transform = ''
}

function onPointer(event: PointerEvent): void {
  if (reduced.value || event.pointerType === 'touch' || !wrapper.value) return
  // The wrapper never tilts. Measuring the card itself would change the outcome
  // with every frame, and make it shake at the edges.
  const rect = wrapper.value.getBoundingClientRect()
  const position = (distance: number, length: number) => Math.max(-1, Math.min(1, distance / (length || 1) * 2 - 1))
  size = { width: rect.width, height: rect.height }
  target.x = position(event.clientX - rect.left, rect.width)
  target.y = position(event.clientY - rect.top, rect.height)
  target.lift = 1
  start()
}

function onEnter(event: PointerEvent): void {
  // Give the light the same rounded corners as your content.
  const content = card.value?.firstElementChild
  if (clip.value && content && content !== clip.value) {
    clip.value.style.borderRadius = getComputedStyle(content).borderRadius
  }
  onPointer(event)
}

function onLeave(): void {
  if (target.lift === 0) return
  Object.assign(target, { x: 0, y: 0, lift: 0 })
  start()
}

function reset(): void {
  Object.assign(target, { x: 0, y: 0, lift: 0 })
  Object.assign(current, target)
  draw()
  stop()
}

watch(reduced, (isReduced) => { if (isReduced) reset() })
// Redraw when a setting changes while the card is tilted.
watch(() => [props.max, props.scale, props.glare], () => { if (target.lift) start() }, { flush: 'post' })
onBeforeUnmount(() => stopLoop?.())
</script>

<template>
  <div
    ref="wrapper"
    class="remco-tilt-card"
    :style="{ perspective: `${perspective}px` }"
    @pointerenter="onEnter"
    @pointermove="onPointer"
    @pointerleave="onLeave"
    @pointercancel="onLeave"
  >
    <div ref="card" class="remco-tilt-card__card">
      <slot />
      <div v-if="glare > 0" ref="clip" class="remco-tilt-card__glare" aria-hidden="true">
        <div ref="light" class="remco-tilt-card__light" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.remco-tilt-card {
  display: block;
}

.remco-tilt-card__card {
  position: relative;
  height: 100%;
  /* Lets your content float above the card with translateZ(). */
  transform-style: preserve-3d;
}

.remco-tilt-card__glare {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.remco-tilt-card__light {
  position: absolute;
  top: 0;
  left: 0;
  width: 180%;
  aspect-ratio: 1;
  opacity: 0;
  background: radial-gradient(closest-side, var(--remco-tilt-card-glare, #fff), transparent);
}
</style>
