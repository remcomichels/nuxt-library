<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'

type Effect = 'rise' | 'blur' | 'clip' | 'scale'

const props = withDefaults(defineProps<{
  /** The HTML element to render. */
  tag?: string
  /** How each child comes in. */
  effect?: Effect
  /** Which child goes first. 'random' is the same on every visit. */
  order?: 'first' | 'last' | 'center' | 'random'
  /** Seconds between one child and the next. */
  stagger?: number
  /** Seconds one child takes. */
  duration?: number
  /** Pixels a child moves up, with 'rise' and 'clip'. */
  distance?: number
  /** Any CSS easing. */
  ease?: string
  /** Plays when the top edge is this far down the screen, in % of its height. */
  start?: number
}>(), {
  tag: 'div',
  effect: 'rise',
  order: 'first',
  stagger: 0.1,
  duration: 1,
  distance: 40,
  ease: 'cubic-bezier(0.22, 1, 0.36, 1)',
  start: 70,
})

// However many children there are, the last one starts within this many seconds.
const MAX_TOTAL_STAGGER = 2

// The start and end of each movement. An empty end means the child's own opacity
// and position. Add your own effect here.
const EFFECTS: Record<Effect, () => Keyframe[]> = {
  rise: () => [{ opacity: 0, translate: `0 ${props.distance}px` }, {}],
  blur: () => [{ opacity: 0, filter: 'blur(16px)' }, {}],
  // Never moves further than its own height, so a line of text slides up from
  // behind a fixed edge. The extra room at the end keeps g, p and y whole.
  clip: () => [
    { translate: `0 min(100%, ${props.distance}px)`, clipPath: 'inset(0 -1em 100%)' },
    { clipPath: 'inset(-0.25em -1em)' },
  ],
  scale: () => [{ opacity: 0, scale: 0.9 }, {}],
}

const { reduced } = useReducedMotion()
const root = ref<HTMLElement>()
// False on the server, so everything is visible without JavaScript.
const animating = ref(false)

let children: Element[] = []
let animations: Animation[] = []
let stopWaiting: (() => void) | undefined

function stop(): void {
  stopWaiting?.()
  stopWaiting = undefined
  for (const animation of animations) animation.cancel()
  animations = []
}

function finish(): void {
  stop()
  animating.value = false
}

function wait(): void {
  finish()
  if (reduced.value || !root.value) return
  // Children that are added after this moment are left alone, so they are visible.
  children = [...root.value.children]
  animating.value = true
  animate()
  for (const animation of animations) animation.pause()
  stopWaiting = whenReached(root.value, props.start, play)
}

function play(): void {
  stop()
  children = children.filter(child => child.isConnected)
  animate()
  if (animations.length === 0) finish()
}

/** Browser animations don't touch the style attribute, so nothing is left behind. */
function animate(): void {
  const turns = getTurns()
  const step = Math.min(props.stagger, MAX_TOTAL_STAGGER / Math.max(1, ...turns))
  animations = children.map((child, index) => child.animate(EFFECTS[props.effect](), {
    duration: props.duration * 1000,
    delay: turns[index]! * step * 1000,
    easing: CSS.supports('transition-timing-function', props.ease) ? props.ease : 'ease-out',
    fill: 'backwards',
  }))
  for (const animation of animations) {
    animation.onfinish = () => {
      if (animations.every(({ playState }) => playState === 'finished')) finish()
    }
  }
}

/** The turn of each child: 0 goes first. Children with the same turn go together. */
function getTurns(): number[] {
  const last = children.length - 1
  if (props.order === 'last') return children.map((_, index) => last - index)
  if (props.order === 'center') return rank(distancesToCenter())
  // Looks random, but gives every child the same number each time.
  if (props.order === 'random') return rank(children.map((_, index) => Math.abs(Math.sin((index + 1) * 12.9898) * 43758.5453 % 1)))
  return children.map((_, index) => index)
}

/** [40, 0, 40, 90] becomes [1, 0, 1, 2]. */
function rank(values: number[]): number[] {
  const sorted = [...new Set(values)].sort((a, b) => a - b)
  return values.map(value => sorted.indexOf(value))
}

/**
 * Measured on screen, so a grid opens up in a circle. Counted in steps of half the
 * lowest child, so rows that differ a little in height still go in pairs.
 */
function distancesToCenter(): number[] {
  const boxes = children.map(child => child.getBoundingClientRect())
  const centerX = (Math.min(...boxes.map(box => box.left)) + Math.max(...boxes.map(box => box.right))) / 2
  const centerY = (Math.min(...boxes.map(box => box.top)) + Math.max(...boxes.map(box => box.bottom))) / 2
  const step = Math.max(1, Math.min(...boxes.map(box => box.height)) / 2)
  return boxes.map(box => Math.round(Math.hypot(
    box.left + box.width / 2 - centerX,
    box.top + box.height / 2 - centerY,
  ) / step))
}

onMounted(wait)
onBeforeUnmount(stop)

watch(reduced, (isReduced) => { if (isReduced) finish() })
// After the render, because a new tag means a new element.
watch(() => ({ ...props }), wait, { flush: 'post' })
</script>

<template>
  <!-- Tabbing to a link inside a child that is still hidden shows everything at once. -->
  <component :is="tag" ref="root" class="remco-stagger-reveal" :data-animating="animating || undefined" @focusin="finish">
    <slot />
  </component>
</template>

<style scoped>
/* Only !important is stronger than a running animation. */
@media print {
  .remco-stagger-reveal[data-animating] > :deep(*) {
    opacity: 1 !important;
    translate: none !important;
    scale: none !important;
    filter: none !important;
    clip-path: none !important;
  }
}
</style>
