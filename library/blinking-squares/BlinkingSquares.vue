<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Width and height of a square, in px. */
  size?: number
  /** Space between the squares, in px. */
  gap?: number
  /** How fast squares light up and fade. 0 holds them still, 3 is the fastest. */
  speed?: number
  /** Share of the squares that is lit, 0–1. */
  amount?: number
  /** Any CSS colour, also var(--name). Empty is the text colour. */
  color?: string
  /** Colour of the light the pointer leaves behind. Empty is the same as `color`. */
  pointerColor?: string
  /** How visible the brightest squares are, 0–1. */
  opacity?: number
  /** How bright a square is when it is not lit, compared to a lit one, 0–1. */
  base?: number
  /** Distance from the pointer that lights up, in px. 0 turns it off. */
  pointerRadius?: number
  /** Seconds the light of the pointer needs to fade. */
  trail?: number
  /** How far the squares fade out from the edges, 0–1. 1 reaches the middle. */
  fade?: number
}>(), {
  size: 5,
  gap: 11,
  speed: 1,
  amount: 0.35,
  color: '',
  pointerColor: '',
  opacity: 0.9,
  base: 0.1,
  pointerRadius: 130,
  trail: 1.4,
  fade: 0.4,
})

interface Square {
  x: number
  y: number
  /** Four fixed random numbers from 0 to 1. */
  random: [number, number, number, number]
  /** Visibility left over by the fade at the edges, 0–1. */
  edge: number
  /** The blink it is in, and how bright that one gets (0 stays dark). */
  blink: number
  peak: number
  /** Light from the pointer: now, where it goes, and ms before it may fade. */
  glow: number
  target: number
  hold: number
}

const root = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const drawn = ref(false)
const { reduced } = useReducedMotion()
const { add } = useRaf()

let context: CanvasRenderingContext2D | null = null
let image: ImageData | undefined
let squares: Square[] = []
let colors = [[0, 0, 0], [0, 0, 0]]
/** Seconds of blinking so far. Starts at a moment with a nice spread. */
let clock = 60
let glowing = false
let sinceDraw = 0
let visible = false
let pointer: { x: number, y: number } | undefined
let stopLoop: (() => void) | undefined
let cleanUp: (() => void) | undefined

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const smooth = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value))

/** Always the same number from 0 to 1 for the same input, so a resize keeps the pattern. */
function random(x: number, y: number, seed: number): number {
  let hash = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177)
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
  hash = Math.imul(hash ^ (hash >>> 16), 2246822519)
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296
}

/**
 * The canvas has one pixel per square. CSS enlarges it and a mask cuts the gaps,
 * so a full screen is only a few thousand pixels to fill.
 */
function layout(): void {
  if (!root.value || !canvas.value || !context) return
  const { clientWidth: width, clientHeight: height } = root.value
  const cell = Math.max(3, props.size + props.gap)
  const columns = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  if (!columns || !rows) return
  const left = Math.floor((width - columns * cell) / 2)
  const top = Math.floor((height - rows * cell) / 2)

  canvas.value.width = columns
  canvas.value.height = rows
  Object.assign(canvas.value.style, {
    left: `${left}px`, top: `${top}px`, width: `${columns * cell}px`, height: `${rows * cell}px`,
  })
  image = context.createImageData(columns, rows)

  // 0 at the edge, 1 from `fade` of the way to the middle.
  const edge = (position: number, length: number) =>
    props.fade > 0 ? smooth(Math.min(position, length - position) / (length / 2 * props.fade)) : 1
  squares = Array.from({ length: columns * rows }, (_, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    const x = left + (column + 0.5) * cell
    const y = top + (row + 0.5) * cell
    // Counted from the middle, because that is where the grid is anchored.
    const seed = (n: number) => random(column - (columns >> 1), row - (rows >> 1), n)
    return {
      x, y, random: [seed(1), seed(2), seed(3), seed(4)], edge: edge(x, width) * edge(y, height),
      blink: -1, peak: 0, glow: 0, target: 0, hold: 0,
    }
  })
  draw()
}

/** Chooses if a square lights up this time. Slow waves make the light gather in drifting areas. */
function choosePeak({ x, y, random: [a, b] }: Square, blink: number): number {
  const wave = Math.sin(x / 170 + clock / 9 + Math.sin(y / 130 - clock / 13)) * Math.sin(y / 150 - clock / 11 + x / 420)
  const chance = clamp(props.amount) ** (1.3 - 1.1 * wave)
  // A few squares are bright, most stay soft.
  const lit = random(a * 1e6, blink, 5) < chance
  return lit ? 0.2 + 0.8 * random(b * 1e6, blink, 6) ** 1.7 : 0
}

function draw(): void {
  if (!context || !image) return
  const { data } = image
  const [color, glowColor] = colors as [number[], number[]]
  const dark = 1 - clamp(props.base)
  const opacity = 255 * clamp(props.opacity)
  squares.forEach((square, index) => {
    // Every square has its own rhythm of 3 to 9 seconds. With the highest speed
    // that is 1 second: WCAG 2.3.1 allows at most 3 flashes per second.
    const progress = clock / (3 + 6 * square.random[2]) + square.random[3]
    const blink = Math.floor(progress)
    if (blink !== square.blink) {
      square.blink = blink
      square.peak = choosePeak(square, blink)
    }
    // Up in a third of the time, then slowly down.
    const phase = progress - blink
    const light = square.peak * (phase < 0.3 ? smooth(phase / 0.3) : smooth((1 - phase) / 0.7))

    const { glow } = square
    const brightness = 1 - dark * (1 - light) * (1 - glow)
    const mix = glow / (glow + light + 0.001)
    for (let i = 0; i < 3; i++) data[index * 4 + i] = color[i]! + (glowColor[i]! - color[i]!) * mix
    data[index * 4 + 3] = opacity * square.edge * brightness
  })
  context.putImageData(image, 0, 0)
  drawn.value = true
}

function tick(_time: number, deltaTime: number): void {
  clock += deltaTime / 1000 * Math.min(3, Math.max(0, props.speed))
  if (glowing) {
    const rise = 1 - Math.exp(-3 * deltaTime / 200)
    const fall = props.trail > 0 ? Math.exp(-3 * deltaTime / (props.trail * 1000)) : 0
    glowing = false
    for (const square of squares) {
      if (square.hold > 0) {
        square.hold -= deltaTime
        square.glow += (square.target - square.glow) * rise
      } else {
        square.glow = square.target = square.glow * fall > 0.004 ? square.glow * fall : 0
      }
      if (square.glow > 0 || square.hold > 0) glowing = true
    }
  }
  // The blinking is so slow that 20 frames per second look the same.
  sinceDraw += deltaTime
  const done = props.speed <= 0 && !glowing
  if (glowing || done || sinceDraw > 45) {
    sinceDraw = 0
    draw()
  }
  if (done) stop()
}

/** Lights the squares along the line from the previous pointer position to this one. */
function onPointer(event: PointerEvent): void {
  if (reduced.value || !visible || !root.value || props.pointerRadius <= 0) return
  const rect = root.value.getBoundingClientRect()
  const to = { x: event.clientX - rect.left, y: event.clientY - rect.top }
  const from = pointer && event.type === 'pointermove' ? pointer : to
  pointer = to
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = dx * dx + dy * dy || 1
  for (const square of squares) {
    const along = clamp(((square.x - from.x) * dx + (square.y - from.y) * dy) / length)
    const distance = Math.hypot(square.x - from.x - along * dx, square.y - from.y - along * dy)
    if (distance >= props.pointerRadius) continue
    const light = (1 - (distance / props.pointerRadius) ** 2) ** 2 * (0.25 + 0.75 * square.random[0])
    if (light < square.target * 0.98) continue
    square.target = light
    // Stay lit for at least half a second. Shaking the pointer then never makes
    // squares flash, and they go out one by one instead of all together.
    square.hold = 500 + 500 * square.random[1]
  }
  glowing = true
  start()
}

function start(): void {
  if (visible && !stopLoop && context && !reduced.value) stopLoop = add(tick)
}

function stop(): void {
  stopLoop?.()
  stopLoop = undefined
}

function readColors(): void {
  if (!canvas.value || !context) return
  // The browser turns names, variables and currentColor into plain numbers.
  const { color, outlineColor } = getComputedStyle(canvas.value)
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!pixel) return
  colors = [color, outlineColor].map((value) => {
    pixel.canvas.width = pixel.canvas.height = 1
    pixel.fillStyle = value
    pixel.fillRect(0, 0, 1, 1)
    return [...pixel.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  })
  draw()
}

onMounted(() => {
  context = canvas.value?.getContext('2d') ?? null
  if (!root.value || !context) return
  const sizes = new ResizeObserver(layout)
  const visibility = new IntersectionObserver((entries) => {
    visible = entries.at(-1)!.isIntersecting
    if (visible) start()
    else stop()
  })
  readColors()
  sizes.observe(root.value)
  visibility.observe(root.value)
  cleanUp = () => {
    sizes.disconnect()
    visibility.disconnect()
    stop()
  }
})

watch(reduced, (isReduced) => {
  if (!isReduced) return start()
  stop()
  for (const square of squares) square.glow = square.target = square.hold = 0
  glowing = false
  draw()
})
watch(() => [props.size, props.gap, props.fade], layout, { flush: 'post' })
watch(() => [props.speed, props.amount, props.base, props.opacity], () => {
  for (const square of squares) square.blink = -1
  draw()
  start()
})
onBeforeUnmount(() => cleanUp?.())
</script>

<template>
  <div
    ref="root"
    class="remco-blinking-squares"
    @pointermove="onPointer"
    @pointerdown="onPointer"
    @pointerleave="pointer = undefined"
  >
    <div class="remco-blinking-squares__layer" aria-hidden="true">
      <canvas
        ref="canvas"
        class="remco-blinking-squares__canvas"
        :class="{ 'is-drawn': drawn }"
        :style="{
          'color': color || 'currentColor',
          'outlineColor': pointerColor || color || 'currentColor',
          '--cell': `${Math.max(3, size + gap)}px`,
          '--gap': `${gap / 2}px`,
          '--end': `${gap / 2 + size}px`,
        }"
        @transitionend="readColors"
        @contextrestored="draw"
      />
    </div>
    <slot />
  </div>
</template>

<style scoped>
/* Isolated, so the squares lie above the background of this element and below its content. */
.remco-blinking-squares {
  position: relative;
  isolation: isolate;
}

.remco-blinking-squares__layer {
  position: absolute;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
}

.remco-blinking-squares__canvas {
  position: absolute;
  max-width: none;
  opacity: 0;
  image-rendering: pixelated;
  mask:
    linear-gradient(90deg, transparent var(--gap), #000 0 var(--end), transparent 0) 0 0 / var(--cell) var(--cell),
    linear-gradient(transparent var(--gap), #000 0 var(--end), transparent 0) 0 0 / var(--cell) var(--cell);
  mask-composite: intersect;
  /* The very short colour transitions fire transitionend, which tells the script
     that a colour changed, whatever changed it (such as a dark mode switch). */
  transition: opacity 0.8s, color 1ms, outline-color 1ms;
}

.remco-blinking-squares__canvas.is-drawn {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .remco-blinking-squares__canvas {
    transition: color 1ms, outline-color 1ms;
  }
}
</style>
