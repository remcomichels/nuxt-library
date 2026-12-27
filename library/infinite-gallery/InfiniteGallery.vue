<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Name of the gallery for screen readers. */
  label?: string
  /** Width of a picture in px. Never wider than 70% of the gallery. */
  itemWidth?: number
  /** Space between the pictures in px. */
  gap?: number
  /** Seconds the plane needs to catch up with your hand. 0 follows it exactly. */
  smoothing?: number
  /** Speed in px per second when nobody touches it. 0 stands still. */
  drift?: number
  /** How much further every other column moves up and down. 0.15 is 15%. */
  depth?: number
  /** Size of the plane while it moves fast. */
  scale?: number
  /** Move the plane with the mouse wheel, instead of scrolling the page. */
  wheel?: boolean
}>(), {
  label: 'Gallery',
  itemWidth: 280,
  gap: 24,
  smoothing: 0.8,
  drift: 12,
  depth: 0.15,
  scale: 0.94,
  wheel: false,
})

// A press that moves less than this (px) is a click.
const CLICK_DISTANCE = 6
// From this speed (px per ms) the plane has the size of the `scale` setting.
const FULL_SPEED = 1.5
// Seconds the plane needs to reach that size.
const SCALE_SMOOTHING = 0.4
// Space the columns are moved up at the start, so their pictures don't line up.
const STAGGER = 300
// Never put more pictures than this in the page by repeating them.
const MAX_ITEMS = 300
const FIELDS = 'input, textarea, select, [contenteditable]'

interface Item {
  element: HTMLElement
  column: number
  width: number
  height: number
  /** Middle of the picture on the plane, before it wraps around. */
  x: number
  y: number
}

const root = ref<HTMLElement>()
const plane = ref<HTMLElement>()
const ready = ref(false)
const visible = ref(false)
const dragging = ref(false)
/** How often the pictures are repeated. Only as often as needed to fill the gallery. */
const copies = ref(1)

const { add } = useRaf()
const { reduced } = useReducedMotion()

let items: Item[] = []
let planeWidth = 0
let columnHeights: number[] = []
/** How far each column has moved up or down. They differ because of `depth`. */
const columnShifts: number[] = []

// `current` is what you see, `target` is where it goes.
const target = { x: 0, y: 0 }
const current = { x: 0, y: 0 }
/** Speed of the hand in px per ms. After letting go it fades out: that is the glide. */
const speed = { x: 0, y: 0 }
/** Distance dragged since the previous frame. */
const dragged = { x: 0, y: 0 }
/** 0 while the plane stands still, 1 while it moves fast. */
let rush = 0

let press: { id: number, x: number, y: number } | undefined
let blockClick = false
let hovered = false
let focused = false
let stopLoop: (() => void) | undefined
let stopObservers: (() => void) | undefined

/** The part of the distance to cover this frame: 95% after `seconds`, at any frame rate. */
const part = (seconds: number, deltaTime: number) => seconds > 0 ? 1 - Math.exp(-3 * deltaTime / (seconds * 1000)) : 1
const settleTime = () => reduced.value ? 0 : props.smoothing
const drifting = () => props.drift !== 0 && !reduced.value && !hovered && !focused && !press
const depthOf = (column: number) => column % 2 && !reduced.value ? 1 + props.depth : 1
/** Keeps a position between -size / 2 and size / 2: what leaves on one side returns on the other. */
const wrap = (position: number, size: number) => position - Math.round(position / size) * size

/** Which of the pictures that are left is best placed here? The one furthest from its own copies. */
function farthest(left: Set<number>, places: Omit<Item, 'element'>[], length: number, x: number, y: number, height: number): number {
  let best = { index: 0, distance: -1 }
  for (const index of left) {
    let distance = Infinity
    for (let copy = index; copy < places.length; copy += length) {
      const place = places[copy]
      // Sideways counts more: columns next to each other can slide past each other.
      if (place) distance = Math.min(distance, Math.hypot(wrap(place.x - x, planeWidth) * 3, wrap(place.y - y, height)))
    }
    if (distance > best.distance) best = { index, distance }
  }
  return best.index
}

/** Divides the pictures over columns. Runs when a size changes, not while moving. */
async function layout(): Promise<void> {
  const originals = plane.value?.firstElementChild?.children
  if (!root.value || !originals?.length || !ready.value) return
  const sizes = ([...originals] as HTMLElement[]).map(element => ({ width: element.offsetWidth, height: element.offsetHeight }))
  const width = sizes[0]!.width
  const tallest = Math.max(...sizes.map(size => size.height))
  if (!width || !tallest) return

  // A smaller plane shows more, so there must be more of it.
  const zoom = Math.min(1, props.scale)
  // A picture may only wrap around when it is completely out of view.
  const columnCount = Math.ceil((root.value.clientWidth / zoom + width) / (width + props.gap))
  const minHeight = root.value.clientHeight / zoom + tallest
  planeWidth = columnCount * (width + props.gap)
  columnHeights = Array.from({ length: columnCount }, () => 0)

  // Fill the shortest column each time. Repeat all pictures until every column is high enough.
  const places: Omit<Item, 'element'>[] = []
  let count = 0
  do {
    const left = new Set(sizes.keys())
    while (left.size) {
      const column = columnHeights.indexOf(Math.min(...columnHeights))
      const x = column * (width + props.gap)
      const top = columnHeights[column]!
      // How high the columns get isn't known yet. This is close enough to keep twins away from the seam.
      const index = farthest(left, places, sizes.length, x, top, minHeight + tallest / 2)
      const { height } = sizes[index]!
      places[count * sizes.length + index] = { column, width, height, x, y: top + (height - sizes[0]!.height) / 2 }
      columnHeights[column] = top + height + props.gap
      left.delete(index)
    }
    count++
  } while (Math.min(...columnHeights) < minHeight && places.length < MAX_ITEMS)

  copies.value = count
  await nextTick()
  if (!plane.value) return
  const elements = [...plane.value.children].flatMap(copy => [...copy.children] as HTMLElement[])
  items = elements.slice(0, places.length).map((element, index) => ({ element, ...places[index]! }))
  // Copies can be clicked, but the Tab key only visits the originals.
  for (const element of plane.value.querySelectorAll<HTMLElement>('[aria-hidden="true"] :is(a, button, input, select, textarea, summary, audio, video, iframe, [tabindex])')) {
    element.tabIndex = -1
  }
  draw()
}

/** The middle of a picture, measured from the middle of the gallery. */
function positionOf({ x, y, column }: Item): { x: number, y: number } {
  const shift = columnShifts[column] ??= -(column * 0.618 % 1) * STAGGER
  return { x: wrap(x + current.x, planeWidth), y: wrap(y + shift, columnHeights[column]!) }
}

function draw(): void {
  if (!plane.value) return
  plane.value.style.transform = rush ? `scale(${1 + (props.scale - 1) * rush})` : ''
  for (const item of items) {
    const { x, y } = positionOf(item)
    item.element.style.transform = `translate(${(x - item.width / 2).toFixed(2)}px, ${(y - item.height / 2).toFixed(2)}px)`
  }
}

function tick(_time: number, deltaTime: number): void {
  const step = part(settleTime(), deltaTime)
  const travelled = { x: 0, y: 0 }
  let moving = dragging.value || drifting()

  for (const axis of ['x', 'y'] as const) {
    if (dragging.value) {
      if (deltaTime) speed[axis] += (dragged[axis] / deltaTime - speed[axis]) * part(0.12, deltaTime)
      dragged[axis] = 0
    } else {
      speed[axis] *= 1 - step
      target[axis] += speed[axis] * deltaTime
    }
    // Diagonal, so new pictures come in from two sides.
    if (drifting()) target[axis] -= props.drift * Math.SQRT1_2 * deltaTime / 1000

    const distance = target[axis] - current[axis]
    const arrived = Math.abs(distance) < 0.05 && Math.abs(speed[axis]) < 0.001
    travelled[axis] = arrived ? distance : distance * step
    current[axis] += travelled[axis]
    if (!arrived) moving = true
  }
  for (const column of columnHeights.keys()) {
    columnShifts[column]! += travelled.y * depthOf(column)
  }

  const pace = deltaTime && !reduced.value ? Math.hypot(travelled.x, travelled.y) / deltaTime : 0
  rush += (Math.min(1, pace / FULL_SPEED) - rush) * part(reduced.value ? 0 : SCALE_SMOOTHING, deltaTime)
  if (rush > 0.001) moving = true
  else rush = 0

  draw()
  if (!moving) sleep()
}

function wake(): void {
  if (visible.value && items.length) stopLoop ??= add(tick)
}

function sleep(): void {
  stopLoop?.()
  stopLoop = undefined
}

function moveBy(x: number, y: number): void {
  target.x += x
  target.y += y
  wake()
}

function onPointerDown(event: PointerEvent): void {
  if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest(FIELDS)) return
  // Catching a plane that still glides is not a click either.
  blockClick = Math.hypot(target.x - current.x, target.y - current.y) > 40
  press = { id: event.pointerId, x: event.clientX, y: event.clientY }
  Object.assign(speed, { x: 0, y: 0 })
  Object.assign(dragged, { x: 0, y: 0 })
}

function onPointerMove(event: PointerEvent): void {
  if (press?.id !== event.pointerId) return
  // The button was released outside the window.
  if (!event.buttons) return onPointerEnd(event)
  const x = event.clientX - press.x
  const y = event.clientY - press.y
  if (!dragging.value) {
    if (Math.hypot(x, y) < CLICK_DISTANCE) return
    dragging.value = blockClick = true
    root.value?.setPointerCapture(event.pointerId)
  } else {
    dragged.x += x
    dragged.y += y
    moveBy(x, y)
  }
  press.x = event.clientX
  press.y = event.clientY
}

/** Also runs when the browser takes over a touch to scroll the page. */
function onPointerEnd(event: PointerEvent): void {
  if (press?.id !== event.pointerId) return
  press = undefined
  dragging.value = false
  wake()
}

function onClick(event: MouseEvent): void {
  // `detail` is 0 when the Enter key made the click.
  if (!blockClick || event.detail === 0) return
  blockClick = false
  event.preventDefault()
  event.stopPropagation()
}

/** Focus must not land in a copy, because screen readers can't see it. The click itself still works. */
function onMouseDown(event: MouseEvent): void {
  if ((event.target as Element).closest('.remco-infinite-gallery__copy[aria-hidden]')) event.preventDefault()
}

function onHover(event: PointerEvent): void {
  if (event.pointerType !== 'mouse') return
  hovered = event.type === 'pointerenter'
  wake()
}

function onKeydown(event: KeyboardEvent): void {
  const direction = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key]
  if (!direction || event.altKey || event.ctrlKey || event.metaKey || (event.target as Element).closest(FIELDS)) return
  event.preventDefault()
  const distance = (items[0]?.width ?? 0) + props.gap
  moveBy(direction[0]! * distance, direction[1]! * distance)
}

/** The Tab key can reach a picture that is out of view: bring it to the middle. */
function onFocus(event: FocusEvent): void {
  const element = event.target as HTMLElement
  if (!element.matches(':focus-visible')) return
  focused = true
  const item = items.find(item => item.element.contains(element))
  if (!item || !root.value) return
  const { x, y } = positionOf(item)
  const inView = Math.abs(x) + item.width / 2 <= root.value.clientWidth / 2
    && Math.abs(y) + item.height / 2 <= root.value.clientHeight / 2
  Object.assign(speed, { x: 0, y: 0 })
  Object.assign(target, current)
  if (inView) return
  moveBy(-x, -y / depthOf(item.column))
}

function onBlur(): void {
  focused = false
  wake()
}

function onWheel(event: WheelEvent): void {
  // With Ctrl it zooms the page.
  if (event.ctrlKey) return
  event.preventDefault()
  // Some mice count in lines instead of pixels.
  const unit = event.deltaMode === 1 ? 16 : 1
  moveBy(-event.deltaX * unit, -event.deltaY * unit)
}

onMounted(() => {
  const originals = plane.value?.firstElementChild
  if (!root.value || !originals) return
  const sizes = new ResizeObserver(() => { void layout().then(wake) })
  const observeSizes = () => {
    sizes.disconnect()
    sizes.observe(root.value!)
    for (const child of originals.children) sizes.observe(child)
  }
  const children = new MutationObserver(observeSizes)
  const visibility = new IntersectionObserver((entries) => {
    visible.value = entries.at(-1)!.isIntersecting
    if (visible.value) wake()
    else sleep()
  })
  ready.value = true
  observeSizes()
  children.observe(originals, { childList: true })
  visibility.observe(root.value)
  stopObservers = () => {
    sizes.disconnect()
    children.disconnect()
    visibility.disconnect()
  }
})
watch([() => ({ ...props }), reduced], () => { void layout().then(wake) }, { flush: 'post' })
onBeforeUnmount(() => {
  stopObservers?.()
  visible.value = false
  sleep()
})
</script>

<template>
  <div
    ref="root"
    class="remco-infinite-gallery"
    :class="{
      'remco-infinite-gallery--ready': ready,
      'remco-infinite-gallery--visible': visible,
      'remco-infinite-gallery--dragging': dragging,
    }"
    :style="{ '--item-width': `${itemWidth}px`, '--gap': `${gap}px` }"
    role="group"
    :aria-label="label"
    :tabindex="ready ? 0 : undefined"
    v-on="wheel ? { wheel: onWheel } : {}"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerEnd"
    @pointercancel="onPointerEnd"
    @pointerenter="onHover"
    @pointerleave="onHover"
    @mousedown="onMouseDown"
    @click.capture="onClick"
    @dragstart.prevent
    @keydown="onKeydown"
    @focusin="onFocus"
    @focusout="onBlur"
  >
    <div ref="plane" class="remco-infinite-gallery__plane">
      <!-- Only the first copy is real for screen readers and the keyboard. -->
      <div
        v-for="copy in copies"
        :key="copy"
        class="remco-infinite-gallery__copy"
        :aria-hidden="copy > 1 ? 'true' : undefined"
      >
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Until the script runs, this is an ordinary grid that you can scroll. */
.remco-infinite-gallery {
  height: var(--remco-infinite-gallery-height, min(80svh, 720px));
  overflow: auto;
}

.remco-infinite-gallery__copy {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(var(--item-width), 100%), 1fr));
  align-items: start;
  gap: var(--gap);
}

@media (scripting: none) {
  .remco-infinite-gallery {
    height: auto;
  }
}

.remco-infinite-gallery--ready {
  position: relative;
  overflow: hidden;
  /* Unlike hidden, the browser can't scroll this when a link gets focus. */
  overflow: clip;
  user-select: none;
  cursor: grab;
  /* Swiping up and down scrolls the page. A swipe that starts sideways moves the plane. */
  touch-action: pan-y pinch-zoom;
}

/* On top of the pictures, because they would cover an ordinary outline. */
.remco-infinite-gallery--ready:focus-visible {
  outline: none;
}

.remco-infinite-gallery--ready:focus-visible::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  border: 3px solid var(--remco-infinite-gallery-focus, currentColor);
  pointer-events: none;
}

.remco-infinite-gallery--dragging,
.remco-infinite-gallery--dragging :deep(*) {
  cursor: grabbing;
}

.remco-infinite-gallery--ready .remco-infinite-gallery__plane {
  position: absolute;
  inset: 0;
}

.remco-infinite-gallery--ready .remco-infinite-gallery__copy {
  display: contents;
}

.remco-infinite-gallery__copy > :deep(*) {
  box-sizing: border-box;
  max-width: 100%;
  margin: 0;
}

.remco-infinite-gallery--ready .remco-infinite-gallery__copy > :deep(*) {
  position: absolute;
  top: 50%;
  left: 50%;
  width: min(var(--item-width), 70%);
}

.remco-infinite-gallery--visible .remco-infinite-gallery__copy > :deep(*) {
  will-change: transform;
}
</style>
