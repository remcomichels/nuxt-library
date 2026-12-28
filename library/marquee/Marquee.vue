<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  speed?: number
  direction?: 'left' | 'right' | 'up' | 'down'
  scrollBoost?: number
  flipOnScroll?: boolean
  pauseOnHover?: boolean
  draggable?: boolean
  lean?: number
  tilt?: number
  fade?: number
}>(), {
  speed: 20,
  direction: 'left',
  scrollBoost: 8,
  flipOnScroll: true,
  pauseOnHover: false,
  draggable: false,
  lean: 0,
  tilt: 0,
  fade: 0,
})

// Extra speed per px/s of scrolling: at 1000 px/s the marquee runs 4 times as fast.
const BOOST_PER_PX = 0.003
// Slower scrolling than this (px/s) doesn't turn the marquee around.
const FLIP_THRESHOLD = 30
// How quickly it reaches a new speed. Higher is snappier.
const EASING = 8
/** The same after a throw, so it rolls on for a while. */
const EASING_THROWN = 1.6
/** Degrees it leans per px/s of scrolling. */
const LEAN_PER_PX = 0.012

const root = useTemplateRef<HTMLElement>('root')
const strip = useTemplateRef<HTMLElement>('strip')

// Measured along the way it moves: the width, or the height when it goes up or down.
const rootLength = ref(0)
const copyLength = ref(0)
const vertical = computed(() => props.direction === 'up' || props.direction === 'down')
const onScreen = ref(false)
const hovered = ref(false)
const focused = ref(false)

const { add } = useRaf()
const { reduced } = useReducedMotion()

const running = computed(() => onScreen.value && !reduced.value && copyLength.value > 0)
// Standing still, content that doesn't fit must be reachable in another way.
const scrollable = computed(() => reduced.value && copyLength.value > rootLength.value)

// Leaning, a corner of the first copy comes loose from the edge. So then there is one before it.
const spare = computed(() => props.lean > 0 && !vertical.value ? 1 : 0)

// Enough to fill the container, plus one that slides in while the first slides out.
const copies = computed(() => {
  if (copyLength.value === 0 || scrollable.value) return 1
  return Math.ceil(rootLength.value / copyLength.value) + 1 + spare.value
})

let x = 0
let velocity = 0
let scrollVelocity = 0
let scrollSign = 1
let lastScrollY = 0
let leaning = 0
/** The drag that is going on: where the pointer is, and how far it came. */
let drag: { pointer: number, at: number, travelled: number } | undefined
let thrown = false
let justDragged = false

function moveTo(position: number): void {
  // Every copy looks the same, so x can wrap: it always stays between -copyLength and 0.
  const length = copyLength.value
  x = length > 0 ? ((position % length) - length) % length : 0
  if (!strip.value) return
  const at = reduced.value ? x : x - spare.value * length
  const skew = Math.abs(leaning) > 0.01 ? ` skew${vertical.value ? 'Y' : 'X'}(${leaning.toFixed(2)}deg)` : ''
  strip.value.style.transform = (vertical.value ? `translate3d(0, ${at}px, 0)` : `translate3d(${at}px, 0, 0)`) + skew
}

function tick(_time: number, deltaTime: number): void {
  if (deltaTime === 0) return
  const seconds = deltaTime / 1000
  const ease = 1 - Math.exp(-EASING * seconds)
  dragged(seconds)

  const measured = (window.scrollY - lastScrollY) / seconds
  lastScrollY = window.scrollY
  if (Math.abs(measured) > FLIP_THRESHOLD) scrollSign = Math.sign(measured)
  scrollVelocity += (measured - scrollVelocity) * ease

  const paused = focused.value || (props.pauseOnHover && hovered.value)
  const boost = Math.min(Math.max(1, props.scrollBoost), 1 + Math.abs(scrollVelocity) * BOOST_PER_PX)
  const sign = (props.direction === 'left' || props.direction === 'up' ? -1 : 1) * (props.flipOnScroll ? scrollSign : 1)
  const target = paused ? 0 : props.speed * boost * sign

  leaning += (Math.max(-props.lean, Math.min(props.lean, scrollVelocity * LEAN_PER_PX)) - leaning) * ease
  if (drag) return moveTo(x)
  velocity += (target - velocity) * (thrown ? 1 - Math.exp(-EASING_THROWN * seconds) : ease)
  if (Math.abs(target - velocity) < 5) thrown = false
  moveTo(x + velocity * seconds)
}

/** px the pointer moved since the last frame. */
let pulled = 0

function dragged(seconds: number): void {
  if (!drag) return
  x += pulled
  velocity += (pulled / seconds - velocity) * (1 - Math.exp(-25 * seconds))
  pulled = 0
}

const along = (event: PointerEvent) => vertical.value ? event.clientY : event.clientX

function onPointerDown(event: PointerEvent): void {
  justDragged = false
  if (!props.draggable || !running.value || event.button !== 0) return
  drag = { pointer: event.pointerId, at: along(event), travelled: 0 }
  pulled = 0
}

function onPointerMove(event: PointerEvent): void {
  if (drag?.pointer !== event.pointerId) return
  const moved = along(event) - drag.at
  drag.at += moved
  drag.travelled += Math.abs(moved)
  pulled += moved
  // Only now, so an ordinary click still reaches a link.
  if (drag.travelled > 5 && !justDragged) {
    justDragged = true
    root.value?.setPointerCapture(event.pointerId)
  }
}

function onPointerUp(event: PointerEvent): void {
  if (drag?.pointer !== event.pointerId) return
  thrown = drag.travelled > 5
  drag = undefined
}

/** Letting go of a drag is not a click on what is under it. */
function onClick(event: MouseEvent): void {
  if (!justDragged) return
  justDragged = false
  event.preventDefault()
  event.stopPropagation()
}

function onPointerEnter(event: PointerEvent): void {
  hovered.value = event.pointerType === 'mouse'
}

// Keyboard users: wait while a link inside has focus, and make sure it is in view.
function onFocusIn(event: FocusEvent): void {
  const target = event.target as HTMLElement
  if (!running.value || !root.value || !strip.value || !target.matches(':focus-visible')) return
  focused.value = true
  velocity = 0
  const outer = root.value.getBoundingClientRect()
  const inner = target.getBoundingClientRect()
  const box = strip.value.getBoundingClientRect()
  if (vertical.value) {
    if (inner.top < outer.top || inner.bottom > outer.bottom) moveTo(box.top - inner.top)
  } else if (inner.left < outer.left || inner.right > outer.right) {
    moveTo(box.left - inner.left)
  }
}

let stopRaf = () => {}
let resizeObserver: ResizeObserver | undefined
let intersectionObserver: IntersectionObserver | undefined

watch(running, (isRunning) => {
  stopRaf()
  stopRaf = () => {}
  drag = undefined
  leaning = 0
  if (!isRunning) return
  lastScrollY = window.scrollY
  scrollVelocity = 0
  stopRaf = add(tick)
})

watch(reduced, (isReduced) => {
  if (isReduced) moveTo(0)
})

/** Observing again also reports the sizes again. */
function measure(): void {
  const firstCopy = strip.value?.firstElementChild
  if (!root.value || !firstCopy) return
  resizeObserver?.disconnect()
  resizeObserver?.observe(root.value, { box: 'border-box' })
  resizeObserver?.observe(firstCopy, { box: 'border-box' })
}

watch(vertical, measure, { flush: 'post' })

onMounted(() => {
  if (!root.value) return

  // Border-box, so a changed gap counts too. Unlike offsetWidth this isn't
  // rounded, which would show as a small jump every time the strip wraps.
  resizeObserver = new ResizeObserver((entries) => {
    for (const { target, borderBoxSize } of entries) {
      const length = (vertical.value ? borderBoxSize[0]?.blockSize : borderBoxSize[0]?.inlineSize) ?? 0
      if (target === root.value) rootLength.value = length
      else copyLength.value = length
    }
  })
  measure()

  intersectionObserver = new IntersectionObserver((entries) => {
    onScreen.value = entries.at(-1)?.isIntersecting ?? false
  })
  intersectionObserver.observe(root.value)
})

onBeforeUnmount(() => {
  stopRaf()
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
})
</script>

<template>
  <div
    ref="root"
    class="remco-marquee"
    :class="{ 'remco-marquee--scrollable': scrollable, 'is-vertical': vertical, 'is-tilted': tilt !== 0, 'is-faded': fade > 0, 'is-draggable': draggable && running }"
    :style="{ '--tilt': `${tilt}deg`, '--fade': `${fade}%` }"
    @pointerenter="onPointerEnter"
    @pointerleave="hovered = false"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @click.capture="onClick"
    @dragstart="draggable && $event.preventDefault()"
    @focusin="onFocusIn"
    @focusout="focused = false"
  >
    <div ref="strip" class="remco-marquee__strip">
      <!-- Only the first copy is real; the others are decoration. -->
      <div
        v-for="copy in copies"
        :key="copy"
        class="remco-marquee__copy"
        :aria-hidden="copy > 1 ? 'true' : undefined"
        :inert="copy > 1"
      >
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.remco-marquee {
  width: 100%;
  /* The long strip must never stretch the layout around it. */
  contain: inline-size;
  overflow: hidden;
  /* Cuts off the sides only, so tall letters and hover effects stay whole. */
  overflow: clip visible;
}

.remco-marquee--scrollable {
  overflow: auto hidden;
}

.remco-marquee__strip {
  display: flex;
  width: max-content;
  white-space: nowrap;
  will-change: transform;
}

.remco-marquee__copy {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--remco-marquee-gap, 2rem);
  /* The same space after the last item, so the seam between copies is invisible. */
  padding-inline-end: var(--remco-marquee-gap, 2rem);
}

/* It takes the height of its parent, and moves through that. */
.remco-marquee.is-vertical {
  height: 100%;
  contain: size;
  overflow: visible clip;
}

.is-vertical .remco-marquee__strip {
  flex-direction: column;
  width: 100%;
  white-space: normal;
}

.is-vertical .remco-marquee__copy {
  flex-direction: column;
  align-items: stretch;
  padding-block-end: var(--remco-marquee-gap, 2rem);
  padding-inline-end: 0;
}

/* Wider than its parent, so no empty corners show. */
.remco-marquee.is-tilted {
  width: 112%;
  margin-inline: -6%;
  rotate: var(--tilt);
}

.remco-marquee.is-faded {
  mask-image: linear-gradient(to right, #0000, #000 var(--fade) calc(100% - var(--fade)), #0000);
}

.remco-marquee.is-faded.is-vertical {
  mask-image: linear-gradient(#0000, #000 var(--fade) calc(100% - var(--fade)), #0000);
}

.remco-marquee.is-draggable {
  cursor: grab;
  touch-action: pan-y;
  user-select: none;
}

.remco-marquee.is-draggable.is-vertical {
  touch-action: pan-x;
}

.remco-marquee.is-draggable:active {
  cursor: grabbing;
}

.remco-marquee--scrollable.is-vertical {
  overflow: hidden auto;
}

/* Without JavaScript nothing moves, so let visitors scroll sideways. */
@media (scripting: none) {
  .remco-marquee {
    overflow: auto hidden;
  }

  .remco-marquee.is-vertical {
    overflow: hidden auto;
  }
}
</style>
