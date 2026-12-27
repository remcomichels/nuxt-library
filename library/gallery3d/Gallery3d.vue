<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Width of a slide in px. On a narrow screen it is at most 70% of the gallery. */
  slideWidth?: number
  /** Space between the slides, in px. */
  gap?: number
  /** 'in': the sides bend towards you. 'out': the sides turn away, like a drum. */
  curve?: 'in' | 'out'
  /** Radius of the curve in px. Smaller bends more. Shrinks along when the slides do. */
  radius?: number
  /** Distance to the viewer in px. Smaller is a stronger 3D effect. */
  perspective?: number
  /** Degrees the ring leans, so the slides at the sides sit higher. Negative is lower. */
  tilt?: number
  /** How much darker a slide gets for every slide between it and the front, 0–1. */
  dim?: number
  /** Seconds until the slides have settled. 0 jumps. */
  smoothing?: number
  /** Seconds each slide stays in front before the next one comes. 0 is off. */
  autoplay?: number
  /** Stops autoplay. For your own pause button. */
  paused?: boolean
}>(), {
  slideWidth: 320,
  gap: 24,
  curve: 'in',
  radius: 900,
  perspective: 1200,
  tilt: 0,
  dim: 0.25,
  smoothing: 0.9,
  autoplay: 0,
  paused: false,
})

const emit = defineEmits<{
  /** Another slide is in front. The first slide is 0. */
  change: [index: number]
}>()

/** Pointer movement in px that turns a click into a drag. */
const DRAG_START = 6
/** Slides fade over this many radians before they disappear from the curve. */
const FADE = 0.15
/** Slides per second. Keeps a wild swipe from spinning on and on. */
const MAX_SPEED = 12
/** Sideways scrolling has ended after this many ms of silence. */
const WHEEL_END = 120

const root = ref<HTMLElement>()
const track = ref<HTMLElement>()
const active = ref(false)
const onScreen = ref(false)
const hovered = ref(false)
const focused = ref(false)
const dragging = ref(false)
const { reduced } = useReducedMotion()
const raf = useRaf()

let slides: HTMLElement[] = []
let slideSize = 0
let rootSize = 0
let front = 0

// Both count in slides and may run past the ends: with 8 slides, 8 is slide 0 again.
let position = 0
let target = 0
/** Slides per second. */
let velocity = 0
/** True while a pointer or the scroll wheel moves the slides directly. */
let held = false

let removeFrame: (() => void) | undefined
let wheelTimer: ReturnType<typeof setTimeout> | undefined
let stop: (() => void) | undefined

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const spacing = () => Math.max(1, slideSize + props.gap)

/** The same distance, but the short way round: between -half and +half the number of slides. */
function shortest(distance: number): number {
  const count = slides.length || 1
  return distance - Math.round(distance / count) * count
}

function draw(): void {
  if (!active.value || slides.length === 0) return
  const { perspective } = props
  const radius = Math.max(1, props.radius * slideSize / props.slideWidth)
  const inward = props.curve === 'in'
  // On a drum, slides past this angle show their back.
  const limit = inward ? 1.4 : Math.acos(radius / (radius + perspective))
  const lean = props.tilt * Math.PI / 180

  slides.forEach((slide, index) => {
    const offset = shortest(index - position)
    const angle = offset * spacing() / radius
    const x = Math.sin(angle) * radius
    const depth = (1 - Math.cos(angle)) * radius
    const y = -Math.sin(lean) * depth
    const z = Math.cos(lean) * depth * (inward ? 1 : -1)

    // Fades at the end of the curve, and where the last slide meets the first.
    const opacity = clamp(Math.min((limit - Math.abs(angle)) / FADE, slides.length - 2 * Math.abs(offset)))
    // Halfway the slide, nearest to the viewer: is there still room, and is it on screen?
    const room = perspective - z - slideSize / 2 * Math.sin(Math.abs(angle))
    const inView = room > perspective * 0.1
      && (Math.abs(x) - slideSize / 2) * perspective / (perspective - z) < rootSize / 2
    // The neighbours of the next front slide stay reachable with Tab.
    const reachable = Math.abs(shortest(index - target)) < 1.5

    const { style } = slide
    style.visibility = (opacity > 0 && inView) || reachable ? '' : 'hidden'
    if (style.visibility === 'hidden') return
    style.opacity = !inView ? '0' : opacity < 1 ? opacity.toFixed(3) : ''
    style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) `
      + `rotateY(${(angle * (inward ? -1 : 1) * 180 / Math.PI).toFixed(3)}deg)`
    const light = (1 - props.dim) ** Math.abs(offset)
    style.filter = light < 0.999 ? `brightness(${light.toFixed(3)})` : ''
  })
  markFront()
}

function markFront(): void {
  const index = slides.findIndex((_, i) => Math.abs(shortest(i - Math.round(position))) < 0.5)
  if (slides[index]?.getAttribute('aria-current') === 'true') return
  for (const slide of slides) slide.removeAttribute('aria-current')
  slides[index]?.setAttribute('aria-current', 'true')
  setFront(index)
}

function setFront(index: number): void {
  if (index < 0 || index === front) return
  front = index
  emit('change', index)
}

function tick(_time: number, deltaTime: number): void {
  if (deltaTime === 0) return
  const seconds = deltaTime / 1000
  const from = position
  if (props.smoothing <= 0) {
    position = target
    velocity = 0
  } else if (held) {
    // Close behind the pointer, so the steps of a scroll wheel look smooth too.
    position += (target - position) * (1 - Math.exp(-seconds / 0.03))
    velocity = (position - from) / seconds
  } else {
    // A spring without bounce, that takes over the speed of the drag. From
    // standstill it covers 95% of the distance in `smoothing` seconds.
    const stiffness = 4.74 / props.smoothing
    const distance = position - target
    const pull = velocity + stiffness * distance
    const decay = Math.exp(-stiffness * seconds)
    position = target + (distance + pull * seconds) * decay
    velocity = (velocity - stiffness * pull * seconds) * decay
  }
  if (Math.abs(target - position) < 0.001 && Math.abs(velocity) < 0.01) finish()
  else draw()
}

function run(): void {
  if (!removeFrame && active.value) removeFrame = raf.add(tick)
}

/** Puts the slides where they were going and stops the loop. */
function finish(): void {
  position = target
  velocity = 0
  removeFrame?.()
  removeFrame = undefined
  draw()
}

function moveBy(steps: number): void {
  if (!active.value) return scrollRow(front + steps)
  if (slides.length < 2) return
  target = Math.round(target) + steps
  // Drawn at once, so the slides next to the new one can take focus.
  draw()
  run()
}

function goTo(index: number): void {
  if (active.value) moveBy(Math.round(shortest(index - Math.round(target))))
  else scrollRow(index)
}

/** The plain row has no front. Its scroll position, from start to end, stands for the slides. */
function scrollRow(index: number): void {
  const count = track.value?.children.length ?? 0
  if (!root.value || count < 2) return
  root.value.scrollLeft = (index + count) % count / (count - 1) * (root.value.scrollWidth - root.value.clientWidth)
}

function onScroll(): void {
  if (active.value || !root.value || !track.value) return
  const length = root.value.scrollWidth - root.value.clientWidth
  if (length > 0) setFront(Math.round(root.value.scrollLeft / length * (track.value.children.length - 1)))
}

/** Lets go of the slides: they roll out and settle on one. `bias` favours a direction. */
function release(bias = 0): void {
  if (!held) return
  held = false
  velocity = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, velocity))
  // Where the spring comes to rest by itself with this speed.
  target = Math.round(target + velocity * 2 * props.smoothing / 4.74 + bias)
  run()
}

// Dragging. The browser keeps vertical swipes for itself (touch-action).
let pointer: { id: number, x: number, from: number, speed: number, time: number } | undefined
let dragged = false

function onPointerDown(event: PointerEvent): void {
  dragged = false
  if (!active.value || slides.length < 2 || !event.isPrimary || event.button !== 0) return
  if ((event.target as Element).closest('input, textarea, select, [contenteditable]')) return
  pointer = { id: event.pointerId, x: event.clientX, from: 0, speed: 0, time: event.timeStamp }
}

function onPointerMove(event: PointerEvent): void {
  if (!pointer || event.pointerId !== pointer.id) return
  if (!dragging.value) {
    if (event.pointerType === 'mouse' && event.buttons === 0) pointer = undefined
    if (!pointer || Math.abs(event.clientX - pointer.x) < DRAG_START) return
    pointer.x = event.clientX
    pointer.from = target = position
    dragging.value = dragged = held = true
    root.value?.setPointerCapture(event.pointerId)
  }
  const next = pointer.from - (event.clientX - pointer.x) / spacing()
  // Measured here and not per frame: a quick flick can be over within one frame.
  const seconds = Math.max(1, event.timeStamp - pointer.time) / 1000
  pointer.speed += ((next - target) / seconds - pointer.speed) * 0.5
  pointer.time = event.timeStamp
  target = next
  run()
}

function onPointerEnd(event: PointerEvent): void {
  if (event.pointerId !== pointer?.id) return
  const { speed, time } = pointer
  pointer = undefined
  if (!dragging.value) return
  dragging.value = false
  // Held still before letting go? Then it doesn't roll on.
  velocity = event.timeStamp - time < 80 ? speed : 0
  release()
}

function onClick(event: MouseEvent): void {
  // The click at the end of a drag. Enter on a link has detail 0.
  if (dragged && event.detail > 0) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  const element = event.target as Element
  const index = slideOf(element)
  if (index >= 0 && !element.closest('a, button, input, textarea, select, label, summary')) goTo(index)
}

function onWheel(event: WheelEvent): void {
  if (!active.value || slides.length < 2 || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
  // Otherwise the browser goes back a page.
  event.preventDefault()
  if (dragging.value) return
  if (!held) target = position
  held = true
  target += event.deltaX / spacing()
  run()
  clearTimeout(wheelTimer)
  wheelTimer = setTimeout(() => { if (!dragging.value) release(Math.sign(event.deltaX) * 0.3) }, WHEEL_END)
}

function onKeydown(event: KeyboardEvent): void {
  if (!active.value || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if ((event.target as Element).closest('input, textarea, select, [contenteditable]')) return
  if (event.key === 'ArrowRight') moveBy(1)
  else if (event.key === 'ArrowLeft') moveBy(-1)
  else if (event.key === 'Home') goTo(0)
  else if (event.key === 'End') goTo(slides.length - 1)
  else return
  event.preventDefault()
  // The slide with focus may disappear at the back, so the gallery takes over.
  root.value?.focus({ preventScroll: true })
}

function onFocusIn(event: FocusEvent): void {
  const element = event.target as Element
  focused.value = true
  if (element.matches(':focus-visible') && slideOf(element) >= 0) goTo(slideOf(element))
}

const slideOf = (element: Element) => slides.findIndex(slide => slide.contains(element))

const playing = computed(() => active.value && onScreen.value && props.autoplay > 0
  && !props.paused && !hovered.value && !focused.value && !dragging.value)

watch([playing, () => props.autoplay], (_new, _old, onCleanup) => {
  if (!playing.value) return
  const timer = setInterval(() => { if (!document.hidden && !held) moveBy(1) }, props.autoplay * 1000)
  onCleanup(() => clearInterval(timer))
})

function start(): void {
  const list = track.value
  const outer = root.value
  if (!list || !outer) return

  const measure = () => {
    rootSize = outer.clientWidth
    slideSize = slides[0]?.offsetWidth ?? 0
    draw()
  }
  const sizes = new ResizeObserver(measure)
  const collect = () => {
    slides = [...list.children].filter(child => child instanceof HTMLElement)
    sizes.disconnect()
    sizes.observe(outer)
    if (slides[0]) sizes.observe(slides[0])
  }
  const children = new MutationObserver(collect)
  const visibility = new IntersectionObserver((entries) => {
    onScreen.value = entries.at(-1)!.isIntersecting
    if (!onScreen.value && !held) finish()
  })

  active.value = true
  outer.scrollLeft = 0
  collect()
  children.observe(list, { childList: true })
  visibility.observe(outer)

  stop = () => {
    stop = undefined
    sizes.disconnect()
    children.disconnect()
    visibility.disconnect()
    clearTimeout(wheelTimer)
    held = dragging.value = active.value = false
    pointer = undefined
    finish()
    for (const slide of slides) {
      slide.removeAttribute('aria-current')
      for (const property of ['visibility', 'opacity', 'transform', 'filter']) slide.style.removeProperty(property)
    }
  }
}

onMounted(() => {
  // With reduced motion it stays the ordinary row from the server HTML.
  watch(reduced, (isReduced) => {
    stop?.()
    if (!isReduced) start()
  }, { immediate: true })
})
watch(() => ({ ...props }), draw, { flush: 'post' })
onBeforeUnmount(() => stop?.())

defineExpose({
  next: () => moveBy(1),
  previous: () => moveBy(-1),
  goTo,
})
</script>

<template>
  <div
    ref="root"
    class="remco-gallery3d"
    :class="{ 'remco-gallery3d--3d': active, 'remco-gallery3d--dragging': dragging }"
    :style="{ perspective: active ? `${perspective}px` : undefined }"
    role="group"
    aria-roledescription="carousel"
    aria-label="Gallery"
    tabindex="0"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerEnd"
    @pointercancel="onPointerEnd"
    @pointerenter="hovered = $event.pointerType === 'mouse'"
    @pointerleave="hovered = false"
    @click.capture="onClick"
    @dragstart="active && $event.preventDefault()"
    @wheel="onWheel"
    @scroll.passive="onScroll"
    @keydown="onKeydown"
    @focusin="onFocusIn"
    @focusout="focused = false"
  >
    <div
      ref="track"
      class="remco-gallery3d__track"
      :style="{ '--slide-width': `${slideWidth}px`, '--slide-gap': `${gap}px` }"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* First an ordinary row that scrolls sideways: without JavaScript and with reduced motion. */
.remco-gallery3d {
  /* A wide row must never stretch the layout around it. */
  contain: inline-size;
  padding-block: var(--remco-gallery3d-space, 32px);
  overflow: auto hidden;
}

.remco-gallery3d:focus-visible {
  outline: 2px solid var(--remco-gallery3d-focus, currentColor);
  outline-offset: -2px;
}

/* With a front slide, the focus ring goes around that instead of the whole width. */
.remco-gallery3d--3d:focus-visible {
  outline: none;
}

.remco-gallery3d--3d:focus-visible .remco-gallery3d__track > :deep([aria-current]) {
  outline: 2px solid var(--remco-gallery3d-focus, currentColor);
  outline-offset: 10px;
}

.remco-gallery3d__track {
  display: flex;
  gap: var(--slide-gap);
  align-items: center;
}

.remco-gallery3d__track > :deep(*) {
  box-sizing: border-box;
  flex: none;
  width: min(var(--slide-width), 70%);
  margin: 0;
}

/* The first slide already waits in the middle, so it doesn't jump when the script starts. */
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .remco-gallery3d:not(.remco-gallery3d--3d) .remco-gallery3d__track > :deep(:first-child) {
    margin-inline-start: calc(50% - min(var(--slide-width), 70%) / 2);
  }
}

.remco-gallery3d--3d {
  /* Cuts off the sides only: slides may grow taller than the gallery. */
  overflow: clip visible;
  cursor: grab;
  user-select: none;
  touch-action: pan-y pinch-zoom;
}

.remco-gallery3d--dragging {
  cursor: grabbing;
}

/* All slides lie on the same spot. The script moves them along the curve. */
.remco-gallery3d--3d .remco-gallery3d__track {
  display: grid;
  justify-items: center;
  transform-style: preserve-3d;
}

.remco-gallery3d--3d .remco-gallery3d__track > :deep(*) {
  grid-area: 1 / 1;
  backface-visibility: hidden;
  will-change: transform;
}
</style>
