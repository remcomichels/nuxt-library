<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  speed?: number
  direction?: 'left' | 'right'
  scrollBoost?: number
  flipOnScroll?: boolean
  pauseOnHover?: boolean
}>(), {
  speed: 20,
  direction: 'left',
  scrollBoost: 8,
  flipOnScroll: true,
  pauseOnHover: false,
})

// Extra speed per px/s of scrolling: at 1000 px/s the marquee runs 4 times as fast.
const BOOST_PER_PX = 0.003
// Slower scrolling than this (px/s) doesn't turn the marquee around.
const FLIP_THRESHOLD = 30
// How quickly it reaches a new speed. Higher is snappier.
const EASING = 8

const root = useTemplateRef<HTMLElement>('root')
const strip = useTemplateRef<HTMLElement>('strip')

const rootWidth = ref(0)
const copyWidth = ref(0)
const onScreen = ref(false)
const hovered = ref(false)
const focused = ref(false)

const { add } = useRaf()
const { reduced } = useReducedMotion()

const running = computed(() => onScreen.value && !reduced.value && copyWidth.value > 0)
// Standing still, content that doesn't fit must be reachable in another way.
const scrollable = computed(() => reduced.value && copyWidth.value > rootWidth.value)

// Enough to fill the container, plus one that slides in while the first slides out.
const copies = computed(() => {
  if (copyWidth.value === 0 || scrollable.value) return 1
  return Math.ceil(rootWidth.value / copyWidth.value) + 1
})

let x = 0
let velocity = 0
let scrollVelocity = 0
let scrollSign = 1
let lastScrollY = 0

function moveTo(position: number): void {
  // Every copy looks the same, so x can wrap: it always stays between -copyWidth and 0.
  const width = copyWidth.value
  x = width > 0 ? ((position % width) - width) % width : 0
  if (strip.value) strip.value.style.transform = `translate3d(${x}px, 0, 0)`
}

function tick(_time: number, deltaTime: number): void {
  if (deltaTime === 0) return
  const seconds = deltaTime / 1000
  const ease = 1 - Math.exp(-EASING * seconds)

  const measured = (window.scrollY - lastScrollY) / seconds
  lastScrollY = window.scrollY
  if (Math.abs(measured) > FLIP_THRESHOLD) scrollSign = Math.sign(measured)
  scrollVelocity += (measured - scrollVelocity) * ease

  const paused = focused.value || (props.pauseOnHover && hovered.value)
  const boost = Math.min(Math.max(1, props.scrollBoost), 1 + Math.abs(scrollVelocity) * BOOST_PER_PX)
  const sign = (props.direction === 'left' ? -1 : 1) * (props.flipOnScroll ? scrollSign : 1)
  const target = paused ? 0 : props.speed * boost * sign

  velocity += (target - velocity) * ease
  moveTo(x + velocity * seconds)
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
  if (inner.left < outer.left || inner.right > outer.right) {
    moveTo(strip.value.getBoundingClientRect().left - inner.left)
  }
}

let stopRaf = () => {}
let resizeObserver: ResizeObserver | undefined
let intersectionObserver: IntersectionObserver | undefined

watch(running, (isRunning) => {
  stopRaf()
  stopRaf = () => {}
  if (!isRunning) return
  lastScrollY = window.scrollY
  scrollVelocity = 0
  stopRaf = add(tick)
})

watch(reduced, (isReduced) => {
  if (isReduced) moveTo(0)
})

onMounted(() => {
  const firstCopy = strip.value?.firstElementChild
  if (!root.value || !firstCopy) return

  // Border-box, so a changed gap counts too. Unlike offsetWidth this isn't
  // rounded, which would show as a small jump every time the strip wraps.
  resizeObserver = new ResizeObserver((entries) => {
    for (const { target, borderBoxSize } of entries) {
      const width = borderBoxSize[0]?.inlineSize ?? 0
      if (target === root.value) rootWidth.value = width
      else copyWidth.value = width
    }
  })
  resizeObserver.observe(root.value, { box: 'border-box' })
  resizeObserver.observe(firstCopy, { box: 'border-box' })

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
    :class="{ 'remco-marquee--scrollable': scrollable }"
    @pointerenter="onPointerEnter"
    @pointerleave="hovered = false"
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

/* Without JavaScript nothing moves, so let visitors scroll sideways. */
@media (scripting: none) {
  .remco-marquee {
    overflow: auto hidden;
  }
}
</style>
