<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'
import { createParticles } from './particles'

const props = withDefaults(defineProps<{
  src: string
  /** Describes the image. Use '' when it is only decoration. */
  alt: string
  /** Space from one particle to the next, in px. */
  gap?: number
  /** Diameter of a particle, in px. */
  size?: number
  /** Seconds until every particle has landed. */
  duration?: number
  /** How far away the particles start, in px. */
  scatter?: number
  /** How far around the pointer particles move, in px. */
  radius?: number
  /** How far the pointer pushes them, in px. */
  strength?: number
  /** Seconds the particles need to flow back. */
  smoothing?: number
  /** Plays when the top edge is this far down the screen, in % of its height. */
  start?: number
}>(), {
  gap: 3,
  size: 2.4,
  duration: 2.4,
  scatter: 160,
  radius: 110,
  strength: 45,
  smoothing: 1.4,
  start: 80,
})

/** Large images get a wider gap instead of more particles than this. */
const MAX_PARTICLES = 90_000
/** Room around the image for particles that fly, in px. */
const MAX_MARGIN = 160

const root = ref<HTMLElement>()
const image = ref<HTMLImageElement>()
const canvas = ref<HTMLCanvasElement>()
// 'image' shows the ordinary image. The other two hide it, in the CSS below.
const state = ref<'server' | 'particles' | 'image'>('server')
const nearby = ref(false)
const failed = ref(false)

const { reduced } = useReducedMotion()
const { add } = useRaf()

let particles: ReturnType<typeof createParticles> = null
/** Same picture as `image`, or a copy of it that we are allowed to read. */
let source: HTMLImageElement | undefined
/** The `src` these particles were made from. */
let shown: string | undefined
let reached = false
let progress = 0
let outdated = true
/** Seconds the loop still has to run. */
let awake = 0
let removeFrame: (() => void) | undefined
let frame = { width: 0, height: 0, left: 0, top: 0, imageWidth: 0 }
/** `x` and `y` follow the pointer with a small delay, and so does `power`. */
const pointer = { x: 0, y: 0, power: 0, targetX: 0, targetY: 0, on: false }

function wake(seconds = 0): void {
  awake = Math.max(awake, seconds)
  if (canvas.value) removeFrame ??= add(tick)
}

function sleep(): void {
  removeFrame?.()
  removeFrame = undefined
  awake = 0
}

function redraw(): void {
  outdated = true
  wake()
}

function fail(): void {
  failed.value = true
  state.value = 'image'
  progress = 0
}

/** One particle for every cell of a grid, except where the image is transparent. */
function readImage(from: HTMLImageElement, width: number, height: number) {
  const gap = Math.max(1, props.gap, Math.sqrt(width * height / MAX_PARTICLES))
  const columns = Math.max(1, Math.round(width / gap))
  const rows = Math.max(1, Math.round(height / gap))
  // Drawn at one pixel per particle, the browser calculates the average colours.
  const small = Object.assign(document.createElement('canvas'), { width: columns, height: rows })
  const context = small.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  // The same crop as `object-fit: cover`.
  const zoom = Math.max(width / from.naturalWidth, height / from.naturalHeight)
  const [drawnWidth, drawnHeight] = [from.naturalWidth * zoom, from.naturalHeight * zoom]
  context.imageSmoothingQuality = 'high'
  context.scale(columns / width, rows / height)
  context.drawImage(from, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight)
  const { data } = context.getImageData(0, 0, columns, rows)

  const places = new Float32Array(columns * rows * 2)
  const colors = new Uint8Array(columns * rows * 4)
  let count = 0
  for (let cell = 0; cell < columns * rows; cell++) {
    if (data[cell * 4 + 3]! < 8) continue
    places[count * 2] = (cell % columns + 0.5) * width / columns
    places[count * 2 + 1] = (Math.floor(cell / columns) + 0.5) * height / rows
    colors.set(data.subarray(cell * 4, cell * 4 + 4), count * 4)
    count++
  }
  return { places: places.slice(0, count * 2), colors: colors.slice(0, count * 4) }
}

/** Makes the canvas larger than the image, but never larger than the page. */
function fitCanvas(element: HTMLCanvasElement, box: DOMRect): void {
  element.style.width = element.style.height = '0'
  const page = document.documentElement
  const margin = Math.min(MAX_MARGIN, Math.max(props.scatter, props.strength * 1.5))
  const room = (space: number) => Math.floor(Math.max(0, Math.min(margin, space)))
  const left = room(box.left)
  const right = room(page.clientWidth - box.right)
  const bottom = room(page.scrollHeight - window.scrollY - box.bottom)
  const width = left + box.width + right
  const height = margin + box.height + bottom
  const ratio = Math.min(2, window.devicePixelRatio)
  element.width = Math.round(width * ratio)
  element.height = Math.round(height * ratio)
  Object.assign(element.style, { left: `${-left}px`, top: `${-margin}px`, width: `${width}px`, height: `${height}px` })
  frame = { width, height, left, top: margin, imageWidth: box.width }
}

/** Reads the image and makes its particles. False when that is not possible yet, or at all. */
function build(): boolean {
  const box = image.value?.getBoundingClientRect()
  if (!canvas.value || !source || !box?.width || !box.height) return false
  try {
    const result = readImage(source, box.width, box.height)
    particles ??= createParticles(canvas.value)
    if (!result || !particles) {
      fail()
      return false
    }
    fitCanvas(canvas.value, box)
    particles.fill(result.places, result.colors)
  } catch {
    // An image from another website may be shown, but not read.
    readCopy()
    return false
  }
  shown = props.src
  outdated = false
  state.value = 'particles'
  return true
}

/** Asks the other website for a copy that may be read (CORS). */
async function readCopy(): Promise<void> {
  const { src } = props
  source = undefined
  const copy = new Image()
  copy.crossOrigin = 'anonymous'
  copy.src = src
  try {
    await copy.decode()
    if (src !== props.src) return
    source = copy
    wake()
  } catch {
    if (src === props.src) fail()
  }
}

function tick(_time: number, deltaTime: number): void {
  const seconds = deltaTime / 1000
  // The particles of a previous image first fly away.
  const replaced = shown !== props.src
  if (outdated || replaced) {
    if (source && (!replaced || !particles || progress === 0)) build()
  }
  if (!particles) return sleep()

  const goal = reached && shown === props.src ? 1 : 0
  const speed = seconds / Math.max(0.01, props.duration)
  progress = goal > progress ? Math.min(1, progress + speed) : Math.max(goal, progress - speed * 2.5)

  // 95% of the way in 0.15 seconds, so a quick flick still draws a trail.
  const step = 1 - Math.exp(-3 * seconds / 0.15)
  const from = { x: pointer.x, y: pointer.y }
  pointer.x += (pointer.targetX - pointer.x) * step
  pointer.y += (pointer.targetY - pointer.y) * step
  pointer.power += (Number(pointer.on) - pointer.power) * step
  if (!pointer.on && pointer.power < 0.01) pointer.power = 0

  particles.draw({
    ...frame,
    progress,
    scatter: props.scatter,
    size: props.size,
    from,
    to: pointer,
    radius: props.radius,
    push: props.strength * pointer.power,
    smoothing: props.smoothing,
    deltaTime: seconds,
  })

  awake -= seconds
  const nextIsReady = source && shown !== props.src
  if (progress === goal && awake <= 0 && !nextIsReady) sleep()
}

/** Particles keep moving for a while after the pointer stops. */
const settle = () => wake(props.smoothing * 1.5 + 0.5)

function onPointer(event: PointerEvent): void {
  if (!canvas.value || !image.value) return
  const box = image.value.getBoundingClientRect()
  pointer.targetX = event.clientX - box.left
  pointer.targetY = event.clientY - box.top
  if (pointer.power === 0) Object.assign(pointer, { x: pointer.targetX, y: pointer.targetY })
  pointer.on = true
  settle()
}

function onLeave(): void {
  pointer.on = false
  settle()
}

function onLoad(): void {
  source = image.value
  wake()
}

/** Shows the ordinary image until there are particles again. */
function release(): void {
  sleep()
  particles = null
  outdated = true
  pointer.on = false
  pointer.power = 0
  if (progress > 0) {
    progress = 1
    state.value = 'image'
  }
}

function onContextLost(event: Event): void {
  if (event.target !== canvas.value) return
  // Tells the browser that we can handle getting it back.
  event.preventDefault()
  release()
  state.value = 'image'
}

let stopWaiting: (() => void) | undefined
let stopObserving: (() => void) | undefined

function waitUntilReached(): void {
  stopWaiting?.()
  if (reached || !root.value) return
  stopWaiting = whenReached(root.value, props.start, () => {
    reached = true
    wake()
  })
}

onMounted(() => {
  if (!root.value || !image.value) return
  // Already visible because JavaScript came late: don't let it fly in again.
  if (reduced.value || getComputedStyle(image.value).opacity === '1') {
    reached = true
    progress = 1
    state.value = 'image'
  } else {
    state.value = 'particles'
  }
  waitUntilReached()

  // The load event may have passed already.
  if (image.value.complete) {
    if (image.value.naturalWidth) onLoad()
    else fail()
  }

  const visibility = new IntersectionObserver((entries) => {
    nearby.value = entries.at(-1)!.isIntersecting
  }, { rootMargin: '25%' })
  const sizes = new ResizeObserver(redraw)
  visibility.observe(root.value)
  sizes.observe(root.value)
  window.addEventListener('resize', redraw)
  stopObserving = () => {
    visibility.disconnect()
    sizes.disconnect()
    window.removeEventListener('resize', redraw)
  }
})

watch(canvas, (element) => {
  if (element) return wake()
  particles?.destroy()
  release()
}, { flush: 'post' })

watch(() => props.src, () => {
  source = undefined
  failed.value = false
  if (!reduced.value && !particles) state.value = 'particles'
  wake()
})
watch(reduced, (value) => {
  if (value) {
    reached = true
    progress = 1
    state.value = 'image'
  }
})
watch(() => props.start, waitUntilReached)
watch(() => [props.gap, props.size, props.radius, props.strength, props.smoothing], () => {
  redraw()
  settle()
})
// Play the flight again to show the new values.
watch(() => [props.duration, props.scatter], () => {
  progress = 0
  redraw()
})

onBeforeUnmount(() => {
  stopWaiting?.()
  stopObserving?.()
  particles?.destroy()
  sleep()
})
</script>

<template>
  <div
    ref="root"
    class="remco-particle-image"
    :data-state="state"
    @pointerenter="onPointer"
    @pointerdown="onPointer"
    @pointermove="onPointer"
    @pointerleave="onLeave"
    @pointercancel="onLeave"
  >
    <img ref="image" class="remco-particle-image__image" :src="src" :alt="alt" draggable="false" @load="onLoad" @error="fail">
    <canvas
      v-if="nearby && !reduced && !failed"
      ref="canvas"
      class="remco-particle-image__canvas"
      aria-hidden="true"
      @webglcontextlost="onContextLost"
      @webglcontextrestored="redraw"
    />
  </div>
</template>

<style scoped>
.remco-particle-image {
  position: relative;
  /* A finger can push sideways; up and down still scrolls the page. */
  touch-action: pan-y pinch-zoom;
}

.remco-particle-image__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.remco-particle-image__canvas {
  position: absolute;
  max-width: none;
  pointer-events: none;
}

/* Browsers draw a broken icon in a canvas that lost its WebGL context. */
[data-state='image'] > .remco-particle-image__canvas {
  visibility: hidden;
}

/* Without JavaScript, or with reduced motion, the image is simply visible. */
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  [data-state='server'] > .remco-particle-image__image,
  [data-state='particles'] > .remco-particle-image__image {
    opacity: 0;
  }

  /* Safety net: if the JavaScript never arrives, show the image after 4 seconds. */
  [data-state='server'] > .remco-particle-image__image {
    animation: remco-particle-image-fallback 1s 4s forwards;
  }
}

@keyframes remco-particle-image-fallback {
  to {
    opacity: 1;
  }
}
</style>
