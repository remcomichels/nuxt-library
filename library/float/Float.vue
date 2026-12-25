<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  x?: number
  y?: number
  rotate?: number
  speed?: number
  seed?: number
}>(), {
  x: 10,
  y: 16,
  rotate: 2,
  speed: 1,
  seed: 1,
})

const TURN = Math.PI * 2
/** How gradually changes come in, in ms. Higher is softer. */
const SOFTNESS = 700

const root = useTemplateRef<HTMLElement>('root')
const { add } = useRaf()
const { reduced } = useReducedMotion()

// Every direction has its own wave. `size` is how far it reaches right now, `angle`
// is where it is in the wave, and `offset` is the head start it gets from the seed.
const waves = {
  x: { size: 0, angle: 0, offset: 0 },
  y: { size: 0, angle: 0, offset: 0 },
  rotate: { size: 0, angle: 0, offset: 0 },
}
const directions = ['x', 'y', 'rotate'] as const

let currentSpeed = 0
let visible = false
let stopLoop: (() => void) | undefined
let observer: IntersectionObserver | undefined

/** Looks random, but always gives the same number from 0 to 1 for the same input. */
function noise(input: number): number {
  const value = Math.sin(input * 12.9898 + 78.233) * 43758.5453
  return value - Math.floor(value)
}

const seedFor = (index: number) => props.seed + index * 0.37
const offsetFor = (index: number) => noise(seedFor(index)) * TURN
/** Between 0.85 and 1.15, so the directions never repeat together. */
const paceFor = (index: number) => 0.85 + noise(seedFor(index) + 0.5) * 0.3

function tick(_time: number, deltaTime: number): void {
  const el = root.value
  if (!el) return

  // Nothing jumps: sizes, speed and seed all glide to their new value. Coming to
  // rest is the same thing, with every size gliding to 0.
  const glide = 1 - Math.exp(-deltaTime / SOFTNESS)
  currentSpeed += (props.speed - currentSpeed) * glide

  directions.forEach((direction, index) => {
    const wave = waves[direction]
    wave.size += ((reduced.value ? 0 : props[direction]) - wave.size) * glide
    wave.offset += (offsetFor(index) - wave.offset) * glide
    wave.angle = (wave.angle + (deltaTime / 1000) * currentSpeed * paceFor(index)) % TURN
  })

  if (reduced.value && directions.every(direction => Math.abs(waves[direction].size) < 0.05)) {
    rest()
    return
  }

  const [x, y, rotate] = directions.map((direction) => {
    const { size, angle, offset } = waves[direction]
    return (Math.sin(angle + offset) * size).toFixed(3)
  })
  // Not `transform`, so a transform from your own CSS keeps working.
  el.style.translate = `${x}px ${y}px`
  el.style.rotate = `${rotate}deg`
}

function start(): void {
  if (stopLoop || !visible || !root.value) return
  root.value.style.willChange = 'translate, rotate'
  stopLoop = add(tick)
}

function stop(): void {
  stopLoop?.()
  stopLoop = undefined
}

/** Exactly back in its own place, with our own styles removed. */
function rest(): void {
  stop()
  for (const direction of directions) waves[direction].size = 0
  if (root.value) Object.assign(root.value.style, { translate: '', rotate: '', willChange: '' })
}

onMounted(() => {
  directions.forEach((direction, index) => { waves[direction].offset = offsetFor(index) })
  currentSpeed = props.speed

  observer = new IntersectionObserver((entries) => {
    visible = entries.at(-1)?.isIntersecting ?? false
    if (!visible) stop()
    else if (!reduced.value) start()
    else rest()
  }, { rootMargin: '100px' })
  if (root.value) observer.observe(root.value)
})

// Turned on, the running loop brings the content to rest by itself.
watch(reduced, (value) => { if (!value) start() })

onBeforeUnmount(() => {
  stop()
  observer?.disconnect()
})
</script>

<template>
  <div ref="root" class="remco-float">
    <slot />
  </div>
</template>

<style scoped>
/* As wide as its content, so it turns around the middle of what you see. */
.remco-float {
  width: fit-content;
  max-width: 100%;
}
</style>
