<script setup lang="ts">
// The part that the 3D picture galleries share: loading, drawing, dragging, clicking and the
// keyboard. A gallery only says where its cards go, with `arrange`.
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { cardAt, createCardRenderer } from './cardRenderer'
import type { Card, CardRenderer, Look, Picture, Scene, View } from './cardRenderer'
import { useRaf } from './useRaf'
import { useReducedMotion } from './useReducedMotion'

const props = withDefaults(defineProps<{
  images: Picture[]
  label: string
  /** Places every card for this moment. Leave out cards that nobody can see. */
  arrange: (view: View) => Scene
  /** px between two cards at the front. */
  spacing: (view: View) => number
  /** The `x` that brings this picture to the front, the nearest one to `view.x`. */
  find: (image: number, view: View) => number
  /** Which way you drag it. 'both' also changes `view.y`. */
  drag?: 'x' | 'y' | 'both'
  /** Width divided by height of a card. */
  ratio: number
  /** In % of the shortest side of a card. */
  rounding: number
  /** 1–100: how strong the 3D effect is. */
  closeness: number
  /** 0–1: how much darker the back is. */
  dim?: number
  /** 0–1: how much the pictures fade out at the edges of the gallery. */
  edge?: number
  /** Cards per second. */
  speed: number
  /** Stands still at every card for a moment. */
  stepped?: boolean
  paused?: boolean
  /** Seconds it glides on after you let go. */
  smoothing: number
}>(), { drag: 'x', dim: 0, edge: 0 })

const emit = defineEmits<{
  /** Someone clicked a picture, or pressed Enter on it. `preventDefault()` stops the link. */
  select: [index: number, event: MouseEvent]
}>()

/** Pointer movement in px that turns a click into a drag. */
const DRAG_START = 6
/** Cards per second. */
const MAX_SPEED = 14
/** In stepped mode, the part of the time that it stands still. */
const REST = 0.45

const root = useTemplateRef<HTMLElement>('root')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const list = useTemplateRef<HTMLElement>('list')
const { reduced } = useReducedMotion()
const raf = useRaf()

/** Drawing works. Until then, and without WebGL, the list is what you see. */
const ready = ref(false)
const failed = ref(false)
const dragging = ref(false)
const pointing = ref(false)

let renderer: CardRenderer | undefined
let scene: Scene = { cards: [] }
let look: Look = { width: 1, height: 1, eye: 1, dim: 0, edge: 0, rounding: 0, fade: [0, 0, 0], focus: [1, 1, 1] }
let size = { width: 0, height: 0 }
let onScreen = false
let removeFrame: (() => void) | undefined

let beats = 0
const position = { x: 0, y: 0 }
const target = { x: 0, y: 0 }
const velocity = { x: 0, y: 0 }
let pace = 1
let pointer: { x: number, y: number } | undefined
/** The picture that has keyboard focus. */
let focused = -1
let hovered: string | undefined
const lifts = new Map<string, number>()

let loaded: (HTMLImageElement | undefined)[] = []
let shown: number[] = []
let waiting: number[] = []
let loading = 0

const smooth = (value: number) => value * value * value * (value * (value * 6 - 15) + 10)
const flow = () => {
  if (!props.stepped) return beats
  const whole = Math.floor(beats)
  return whole + smooth(Math.max(0, (beats - whole - REST) / (1 - REST)))
}
const viewNow = (): View => ({ ...size, side: Math.min(size.width, size.height), flow: flow(), x: position.x, y: position.y })

/** Any CSS colour as three numbers from 0 to 1. */
function numbers(colour: string): number[] {
  const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')
  if (!context) return [0, 0, 0]
  context.fillStyle = colour
  context.fillRect(0, 0, 1, 1)
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => value / 255)
}

function draw(): void {
  if (!renderer || !canvas.value || size.width === 0) return
  const view = viewNow()
  scene = props.arrange(view)
  const longest = scene.longest ?? scene.cards.reduce((most, card) => Math.max(most, card.width, card.height), 1)
  const sharpness = Math.min(2, window.devicePixelRatio || 1)
  if (renderer.reserve(props.images.length, props.ratio, longest * sharpness)) {
    shown = props.images.map(() => 0)
    waiting = loaded.flatMap((image, index) => image ? [index] : [])
  }
  // One per frame: preparing a large picture takes a few milliseconds.
  const next = waiting.shift()
  if (next !== undefined && loaded[next]) {
    renderer.picture(next, loaded[next])
    shown[next] = Math.max(shown[next] ?? 0, 0.01)
  }
  for (const card of scene.cards) card.opacity = (card.opacity ?? 1) * (shown[card.image] ?? 0)
  look = {
    ...look,
    ...size,
    eye: view.side * 60 / Math.max(1, props.closeness),
    dim: props.dim,
    edge: props.edge,
    rounding: props.rounding / 100,
  }
  const marked = focused < 0 ? undefined : frontOf(focused)
  renderer.draw(scene, look, card => [lifts.get(card.key) ?? 0, card === marked ? 1 : 0])
}

/** Of all cards with this picture, the one that is nearest to the middle. */
function frontOf(image: number): Card | undefined {
  let best: Card | undefined
  let least = Infinity
  for (const card of scene.cards) {
    const distance = Math.hypot(card.x, card.y, card.z)
    if (card.image === image && distance < least) [best, least] = [card, distance]
  }
  return best
}

const moves = () => props.speed !== 0 && !props.paused && !reduced.value && focused < 0

function tick(_time: number, deltaTime: number): void {
  const seconds = deltaTime / 1000
  let busy = false

  // Waits for a mouse that points at a link, so you can click it.
  const wanted = pointing.value || dragging.value ? 0 : 1
  pace += (wanted - pace) * (1 - Math.exp(-seconds / 0.12))
  if (moves()) {
    // With steps it only stops between two cards.
    const between = props.stepped && (beats - Math.floor(beats)) > REST
    beats += props.speed * seconds * (between && !dragging.value ? 1 : pace)
    busy = pace > 0.002 || between
  }

  for (const axis of ['x', 'y'] as const) {
    if (props.smoothing <= 0 || reduced.value) {
      position[axis] = target[axis]
      velocity[axis] = 0
    } else if (dragging.value) {
      const from = position[axis]
      position[axis] += (target[axis] - from) * (1 - Math.exp(-seconds / 0.03))
      if (seconds > 0) velocity[axis] = (position[axis] - from) / seconds
    } else {
      // A spring without bounce that takes over the speed of the drag.
      const stiffness = 4.74 / props.smoothing
      const distance = position[axis] - target[axis]
      const pull = velocity[axis] + stiffness * distance
      const decay = Math.exp(-stiffness * seconds)
      position[axis] = target[axis] + (distance + pull * seconds) * decay
      velocity[axis] = (velocity[axis] - stiffness * pull * seconds) * decay
    }
    if (Math.abs(target[axis] - position[axis]) > 0.0005 || Math.abs(velocity[axis]) > 0.005) busy = true
    else [position[axis], velocity[axis]] = [target[axis], 0]
  }

  draw()

  shown.forEach((value, index) => {
    if (value === 0 || value === 1) return
    shown[index] = reduced.value ? 1 : Math.min(1, value + seconds / 0.5)
    busy = true
  })
  if (waiting.length > 0) busy = true
  if (point()) busy = true
  if (!busy) stop()
}

/** Which card is under the mouse? True while a card is still coming up or going down. */
function point(): boolean {
  const card = pointer && !dragging.value ? cardAt(scene, look, pointer.x, pointer.y) : undefined
  const link = card && props.images[card.image]?.href !== undefined
  hovered = link ? card.key : undefined
  pointing.value = Boolean(link)
  let busy = false
  if (hovered && !lifts.has(hovered)) lifts.set(hovered, 0)
  for (const [key, lift] of lifts) {
    const goal = key === hovered ? 1 : 0
    const next = reduced.value ? 0 : lift + (goal - lift) * 0.18
    if (Math.abs(goal - next) > 0.004) busy = !reduced.value
    if (goal === 0 && next < 0.004) lifts.delete(key)
    else lifts.set(key, Math.abs(goal - next) < 0.004 ? goal : next)
  }
  return busy
}

function run(): void {
  if (!removeFrame && ready.value && onScreen) removeFrame = raf.add(tick)
}

function stop(): void {
  removeFrame?.()
  removeFrame = undefined
}

/** Puts what it moved by itself into `target`, so a step never ends halfway a card. */
function takeOver(): void {
  if (!props.stepped) return
  const moved = flow()
  beats = 0
  position.x += moved
  target.x += moved
}

function moveBy(cards: number): void {
  takeOver()
  target.x = (props.stepped ? Math.round(target.x) : target.x) + cards
  run()
}

function goTo(image: number): void {
  takeOver()
  target.x = props.find(image, { ...viewNow(), ...target })
  run()
}

let drag: { id: number, x: number, y: number, fromX: number, fromY: number, mouse: boolean, time: number, speedX: number, speedY: number } | undefined
let dragged = false

function onPointerDown(event: PointerEvent): void {
  dragged = false
  if (!ready.value || !event.isPrimary || event.button !== 0) return
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, fromX: 0, fromY: 0, mouse: event.pointerType === 'mouse', time: event.timeStamp, speedX: 0, speedY: 0 }
}

function onPointerMove(event: PointerEvent): void {
  if (event.pointerType !== 'touch' && canvas.value) {
    const box = canvas.value.getBoundingClientRect()
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top }
    run()
  }
  if (!drag || event.pointerId !== drag.id) return
  const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y]
  if (!dragging.value) {
    if (drag.mouse && event.buttons === 0) drag = undefined
    // On a touch screen, up and down scrolls the page.
    if (!drag || Math.abs(props.drag === 'x' || !drag.mouse ? dx : props.drag === 'y' ? dy : Math.hypot(dx, dy)) < DRAG_START) return
    takeOver()
    Object.assign(target, position)
    Object.assign(drag, { x: event.clientX, y: event.clientY, fromX: position.x, fromY: position.y })
    dragging.value = dragged = true
    root.value?.setPointerCapture(event.pointerId)
    return
  }
  const step = Math.max(1, props.spacing(viewNow()))
  const next = props.drag === 'y'
    ? { x: drag.fromX - (drag.mouse ? dy : dx) / step, y: 0 }
    : { x: drag.fromX - dx / step, y: props.drag === 'both' && drag.mouse ? drag.fromY - dy / step : drag.fromY }
  const seconds = Math.max(1, event.timeStamp - drag.time) / 1000
  drag.speedX += ((next.x - target.x) / seconds - drag.speedX) * 0.5
  drag.speedY += ((next.y - target.y) / seconds - drag.speedY) * 0.5
  drag.time = event.timeStamp
  Object.assign(target, next)
  run()
}

function onPointerEnd(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.id) return
  const last = drag
  drag = undefined
  if (!dragging.value) return
  dragging.value = false
  const limit = (speed: number) => event.timeStamp - last.time < 80 ? Math.max(-MAX_SPEED, Math.min(MAX_SPEED, speed)) : 0
  velocity.x = limit(last.speedX)
  velocity.y = limit(last.speedY)
  // Where the spring comes to rest by itself with this speed.
  target.x += velocity.x * 2 * props.smoothing / 4.74
  target.y += velocity.y * 2 * props.smoothing / 4.74
  if (props.stepped) target.x = Math.round(target.x)
  run()
}

function onLeave(): void {
  pointer = undefined
  run()
}

function onClick(event: MouseEvent): void {
  if (dragged || !canvas.value) return
  const box = canvas.value.getBoundingClientRect()
  const card = cardAt(scene, look, event.clientX - box.left, event.clientY - box.top)
  if (!card) return
  const link = list.value?.children[card.image]?.querySelector('a')
  // The real link does the work, so Ctrl-click and routers work as always.
  if (link) link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey }))
  else emit('select', card.image, event)
}

function onKeydown(event: KeyboardEvent): void {
  if (!ready.value || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const [back, on] = props.drag === 'y' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
  if (event.key !== back && event.key !== on) return
  event.preventDefault()
  moveBy(event.key === on ? 1 : -1)
}

function onFocus(index: number, event: FocusEvent): void {
  if (!ready.value || !(event.target as Element).matches(':focus-visible')) return
  focused = index
  goTo(index)
}

function onBlur(): void {
  focused = -1
  run()
}

function load(): void {
  const turn = ++loading
  loaded = props.images.map(() => undefined)
  shown = props.images.map(() => 0)
  waiting = []
  props.images.forEach((picture, index) => {
    const image = new Image()
    // Pictures from another website may only be drawn when that site allows it (CORS).
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      if (turn !== loading) return
      loaded[index] = image
      waiting.push(index)
      run()
    }
    image.src = picture.src
  })
}

/** `color` and `caret-color` carry the two CSS variables, so any notation works. */
function readColours(): void {
  if (!canvas.value) return
  const style = getComputedStyle(canvas.value)
  look.fade = numbers(style.color)
  look.focus = numbers(style.caretColor)
}

/** The short transition on the canvas ends when a colour changed, for example when the page turns light. */
function onRecolour(): void {
  readColours()
  draw()
}

function measure(): void {
  if (!canvas.value) return
  const { clientWidth: width, clientHeight: height } = canvas.value
  const sharpness = Math.min(2, window.devicePixelRatio || 1)
  size = { width, height }
  canvas.value.width = Math.round(width * sharpness)
  canvas.value.height = Math.round(height * sharpness)
  readColours()
  // At once: changing the size makes the canvas empty.
  draw()
}

let sizes: ResizeObserver | undefined
let sight: IntersectionObserver | undefined

function begin(): void {
  if (renderer || failed.value || !canvas.value) return
  renderer = createCardRenderer(canvas.value)
  if (!renderer) {
    failed.value = true
    return
  }
  ready.value = true
  sizes = new ResizeObserver(measure)
  sizes.observe(canvas.value)
  load()
}

function onLost(): void {
  stop()
  renderer = undefined
  ready.value = false
  failed.value = true
}

onMounted(() => {
  sight = new IntersectionObserver((entries) => {
    const near = entries.at(-1)!.isIntersecting
    if (near) begin()
    onScreen = near
    if (near) run()
    else stop()
  }, { rootMargin: '200px' })
  if (root.value) sight.observe(root.value)
})

watch(() => props.images.map(picture => picture.src).join('\n'), () => { if (renderer) load() })
watch(reduced, run)
// Anything else that changes: draw it once more. The loop stops by itself.
watch(() => ({ ...props }), run, { flush: 'post' })

onBeforeUnmount(() => {
  loading++
  stop()
  sight?.disconnect()
  sizes?.disconnect()
  renderer?.destroy()
  renderer = undefined
})

const links = computed(() => props.images.some(picture => picture.href !== undefined))

defineExpose({ next: () => moveBy(1), previous: () => moveBy(-1), goTo })
</script>

<template>
  <div
    ref="root"
    class="remco-card-stage"
    :class="{ 'is-ready': ready, 'is-plain': failed, 'is-dragging': dragging, 'is-pointing': pointing }"
    role="group"
    :aria-label="label"
    :tabindex="links ? undefined : 0"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerEnd"
    @pointercancel="onPointerEnd"
    @pointerleave="onLeave"
    @keydown="onKeydown"
    @dragstart.prevent
  >
    <canvas v-if="!failed" ref="canvas" class="remco-card-stage__canvas" aria-hidden="true" @click="onClick" @transitionend="onRecolour" @webglcontextlost="onLost" />
    <ul ref="list" class="remco-card-stage__list">
      <li v-for="(picture, index) in images" :key="index">
        <a v-if="picture.href !== undefined" :href="picture.href" @click="emit('select', index, $event)" @focus="onFocus(index, $event)" @blur="onBlur">
          <img :src="picture.src" :alt="picture.alt" loading="lazy" :style="{ aspectRatio: ratio }">
        </a>
        <img v-else :src="picture.src" :alt="picture.alt" loading="lazy" :style="{ aspectRatio: ratio }">
      </li>
    </ul>
  </div>
</template>

<style scoped>
.remco-card-stage {
  position: relative;
  height: var(--remco-gallery-height, min(80svh, 640px));
  overflow: hidden;
  user-select: none;
  /* Up and down keeps scrolling the page on a touch screen. */
  touch-action: pan-y pinch-zoom;
}

.remco-card-stage.is-ready {
  cursor: grab;
}

.remco-card-stage.is-pointing {
  cursor: pointer;
}

.remco-card-stage.is-dragging {
  cursor: grabbing;
}

.remco-card-stage:focus-visible {
  outline: 2px solid var(--remco-gallery-focus, light-dark(#0e0e0e, #fff));
  outline-offset: -2px;
}

.remco-card-stage__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  color: var(--remco-gallery-fade, light-dark(#f1f2ee, #08080a));
  caret-color: var(--remco-gallery-focus, light-dark(#0e0e0e, #fff));
  transition: color 1ms, caret-color 1ms;
}

/* Without JavaScript or WebGL: a plain row that scrolls sideways. */
.remco-card-stage__list {
  position: relative;
  display: flex;
  gap: 16px;
  align-items: center;
  box-sizing: border-box;
  height: 100%;
  margin: 0;
  padding: 16px;
  overflow: auto hidden;
  list-style: none;
}

.remco-card-stage__list li {
  flex: none;
  margin: 0;
  padding: 0;
}

.remco-card-stage__list img {
  display: block;
  width: auto;
  height: 260px;
  max-width: none;
  object-fit: cover;
}

/* The drawing takes over. The list stays for the keyboard and screen readers. */
@media (scripting: enabled) {
  .remco-card-stage:not(.is-plain) .remco-card-stage__list {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    pointer-events: none;
  }
}
</style>
