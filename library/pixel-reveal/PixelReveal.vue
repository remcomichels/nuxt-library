<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'

type Pattern = 'random' | 'center' | 'sweep' | 'sharpen'
type Direction = 'up' | 'down' | 'left' | 'right'
type Cell = { column: number, row: number, order: number, step: number }

const props = withDefaults(defineProps<{
  src: string
  /** Describes the image. Leave it empty when the image is only decoration. */
  alt?: string
  /** The order in which the blocks appear. */
  pattern?: Pattern
  /** The way 'sweep' moves: 'up' starts at the bottom, 'right' starts at the left. */
  direction?: Direction
  /** Largest blocks, in px. They are cut in four until the image is sharp. Below 12 they turn sharp at once. */
  size?: number
  /** Seconds. */
  duration?: number
  /** Plays when the top edge is this far down the screen, in % of its height. */
  start?: number
  /** Blocks have this colour just before they show the image. */
  color?: string | null
}>(), {
  alt: '',
  pattern: 'random',
  direction: 'up',
  size: 64,
  duration: 1.6,
  start: 80,
  color: null,
})

// Other attributes, such as width, height and srcset, go to the <img>.
defineOptions({ inheritAttrs: false })

// The part of `duration` that passes before the last block starts.
const SPREAD: Record<Pattern, number> = { random: 0.55, center: 0.6, sweep: 0.6, sharpen: 0 }
// How ragged the edge of the moving patterns is, from 0 to 1.
const RAGGED = 0.3

const root = ref<HTMLElement>()
const image = ref<HTMLImageElement>()
const canvas = ref<HTMLCanvasElement>()
// 'server' until the component is mounted. The CSS below hides the image until 'shown'.
const state = ref<'server' | 'waiting' | 'playing' | 'shown'>('server')

const { add } = useRaf()
const { reduced } = useReducedMotion()

// The whole image at every block size, from large blocks to sharp.
let levels: HTMLCanvasElement[] = []
let cells: Cell[] = []
let elapsed = 0
let seed = 0
let playId = 0
let cleanups: (() => void)[] = []

function stop(): void {
  playId++
  for (const cleanup of cleanups) cleanup()
  cleanups = []
  levels = []
  cells = []
}

/** Removes the canvas, so only the plain image is left. */
function show(): void {
  stop()
  state.value = 'shown'
}

function waitForScroll(): void {
  stop()
  if (!root.value) return
  state.value = 'waiting'
  cleanups.push(whenReached(root.value, props.start, play))
}

/** Plays the reveal now, also when it has already played. */
async function play(): Promise<void> {
  stop()
  if (reduced.value || !image.value) return show()
  const id = playId
  state.value = 'waiting'
  // Waits for loading too. It also fails for a broken image, which has no width.
  await image.value.decode().catch(() => {})
  if (id !== playId) return
  if (!image.value.naturalWidth) return show()
  state.value = 'playing'
  await nextTick()
  if (id !== playId || !root.value) return

  elapsed = 0
  seed = Math.random() * 100
  // This also reports once at the start, before the first frame.
  const resize = new ResizeObserver(prepare)
  resize.observe(root.value)
  // Nobody sees the rest once it is off-screen.
  const visible = new IntersectionObserver((entries) => {
    if (!entries.at(-1)?.isIntersecting) show()
  }, { rootMargin: '10%' })
  visible.observe(root.value)
  cleanups.push(() => resize.disconnect(), () => visible.disconnect(), add(tick))
}

function createLevel(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const level = document.createElement('canvas')
  level.width = width
  level.height = height
  const context = level.getContext('2d')
  if (context) context.imageSmoothingQuality = 'high'
  return [level, context]
}

/** Where the browser draws the image inside its box, with object-fit and object-position. */
function imageRect(element: HTMLImageElement, width: number, height: number, ratio: number): [number, number, number, number] {
  const { objectFit, objectPosition } = getComputedStyle(element)
  if (objectFit === 'fill') return [0, 0, width, height]
  const scales = [width / element.naturalWidth, height / element.naturalHeight]
  const scale = objectFit === 'contain' ? Math.min(...scales) : Math.max(...scales)
  const size = [element.naturalWidth * scale, element.naturalHeight * scale] as const
  const [x, y] = objectPosition.split(' ').map((position, index) => {
    const value = Number.parseFloat(position)
    return position.endsWith('%') ? ([width, height][index]! - size[index]!) * value / 100 : value * ratio
  })
  return [x || 0, y || 0, ...size]
}

/** Draws the image at every block size. Runs at the start and after a resize. */
function prepare(): void {
  if (!root.value || !image.value || !canvas.value) return
  const { clientWidth, clientHeight } = root.value
  if (!clientWidth || !clientHeight) return
  const ratio = Math.min(2, window.devicePixelRatio)
  const width = Math.round(clientWidth * ratio)
  const height = Math.round(clientHeight * ratio)
  const size = Math.max(4, props.size)
  const columns = Math.max(1, Math.round(clientWidth / size))
  const rows = Math.max(1, Math.round(clientHeight / (clientWidth / columns)))

  const [sharp, context] = createLevel(width, height)
  if (!context) return show()
  context.drawImage(image.value, ...imageRect(image.value, width, height, ratio))
  levels = [sharp]
  // From small to large blocks, so every block is the average of the four before it.
  for (let split = 2 ** Math.max(0, Math.floor(Math.log2(size / 6))); split >= 1; split /= 2) {
    const [level, levelContext] = createLevel(columns * split, rows * split)
    levelContext?.drawImage(levels[0]!, 0, 0, level.width, level.height)
    levels.unshift(level)
  }

  cells = Array.from({ length: columns * rows }, (_, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    return { column, row, order: orderOf((column + 0.5) / columns, (row + 0.5) / rows, clientWidth / clientHeight), step: -1 }
  })
  // Use the whole range from 0 to 1, so the first block appears at once.
  const orders = cells.map(cell => cell.order).sort((a, b) => a - b)
  const first = orders[0]!
  const range = orders.at(-1)! - first || 1
  for (const cell of cells) cell.order = (cell.order - first) / range
  canvas.value.width = width
  canvas.value.height = height
  draw()
}

/** When a block appears: a lower number is earlier. x and y are its place, from 0 to 1. */
function orderOf(x: number, y: number, aspect: number): number {
  const hash = Math.sin(x * 129.898 + y * 782.33 + seed) * 43758.5453
  const chance = hash - Math.floor(hash)
  if (props.pattern === 'sharpen') return 0
  if (props.pattern === 'random') return chance
  const place = props.pattern === 'center'
    ? Math.hypot((x - 0.5) * aspect, y - 0.5) / Math.hypot(aspect / 2, 0.5)
    : { up: 1 - y, down: y, left: 1 - x, right: x }[props.direction]
  return place * (1 - RAGGED) + chance * RAGGED
}

/** Draws only the blocks that change in this frame. */
function draw(): void {
  const context = canvas.value?.getContext('2d')
  if (!canvas.value || !context || !cells.length) return
  const { width, height } = canvas.value
  const { column: lastColumn, row: lastRow } = cells.at(-1)!
  const spread = SPREAD[props.pattern]
  const firstStep = props.color ? -1 : 0
  const progress = elapsed / props.duration
  context.imageSmoothingEnabled = false

  for (const cell of cells) {
    const own = (progress - cell.order * spread) / (1 - spread)
    if (own < 0) continue
    // Step 0 is the colour, if there is one. After that, one step per level.
    const step = Math.min(levels.length, Math.floor(own * (levels.length - firstStep)) + 1 + firstStep)
    if (step === cell.step) continue
    cell.step = step

    // Whole pixels, so there are no lines between the blocks.
    const x = Math.round(cell.column * width / (lastColumn + 1))
    const y = Math.round(cell.row * height / (lastRow + 1))
    const w = Math.round((cell.column + 1) * width / (lastColumn + 1)) - x
    const h = Math.round((cell.row + 1) * height / (lastRow + 1)) - y
    context.clearRect(x, y, w, h)
    if (step === 0) {
      context.fillStyle = props.color!
      context.fillRect(x, y, w, h)
    } else if (step === levels.length) {
      context.drawImage(levels.at(-1)!, x, y, w, h, x, y, w, h)
    } else {
      const split = 2 ** (step - 1)
      context.drawImage(levels[step - 1]!, cell.column * split, cell.row * split, split, split, x, y, w, h)
    }
  }
}

function tick(_time: number, deltaTime: number): void {
  elapsed += deltaTime / 1000
  if (elapsed >= props.duration) show()
  else draw()
}

onMounted(() => {
  // Already visible (JavaScript came late): don't hide it again.
  if (reduced.value || !image.value || getComputedStyle(image.value).opacity === '1') return show()
  waitForScroll()
})
onBeforeUnmount(stop)

watch(reduced, (isReduced) => { if (isReduced) show() })
// After the DOM update, so the <img> already has the new address.
watch(() => props.src, waitForScroll, { flush: 'post' })
watch(() => props.start, () => { if (state.value === 'waiting') waitForScroll() })
watch(() => [props.pattern, props.direction, props.size, props.duration, props.color], () => {
  if (state.value !== 'waiting') play()
})

defineExpose({ play })
</script>

<template>
  <div ref="root" class="remco-pixel-reveal" :class="$attrs.class" :style="($attrs.style as string)" :data-state="state">
    <!-- decoding="sync": the image is there in the same frame as the canvas goes away. -->
    <img ref="image" decoding="sync" v-bind="{ ...$attrs, class: undefined, style: undefined }" :src="src" :alt="alt">
    <canvas v-if="state === 'playing'" ref="canvas" aria-hidden="true" @contextlost="show" />
  </div>
</template>

<style scoped>
.remco-pixel-reveal {
  position: relative;
  overflow: hidden;
  background: var(--remco-pixel-reveal-background, transparent);
}

/* The heights let the image fill the component when you give it a height. */
img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: var(--remco-pixel-reveal-fit, cover);
  object-position: var(--remco-pixel-reveal-position, center);
}

canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

[data-state='waiting'] > img,
[data-state='playing'] > img {
  opacity: 0;
}

/* Without JavaScript, or with reduced motion, the image is simply visible. */
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  /* Safety net: if the JavaScript never arrives, show the image after 4 seconds. */
  [data-state='server'] > img {
    opacity: 0;
    animation: remco-pixel-reveal-fallback 0.5s 4s forwards;
  }
}

@keyframes remco-pixel-reveal-fallback {
  to {
    opacity: 1;
  }
}

@media print {
  [data-state] > img {
    opacity: 1;
  }

  canvas {
    display: none;
  }
}
</style>
