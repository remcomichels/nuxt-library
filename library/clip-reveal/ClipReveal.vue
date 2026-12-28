<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'

type Direction = 'up' | 'down' | 'left' | 'right'
type Shape = 'side' | 'circle' | 'curtain' | 'window' | 'slant' | 'blinds'

const props = withDefaults(defineProps<{
  /** What the opening looks like. */
  shape?: Shape
  /** The way the opening moves: 'up' starts at the bottom, 'right' starts at the left. A circle and a window always open from the middle. */
  direction?: Direction
  /** Seconds. */
  duration?: number
  /** Seconds. */
  delay?: number
  /** Zoom of the content at the start; it settles at 1. */
  scale?: number
  /** Any CSS easing. */
  ease?: string
  /** Opens when the top edge is this far down the screen, in % of its height. */
  start?: number
}>(), {
  shape: 'side',
  direction: 'up',
  duration: 1,
  delay: 0,
  scale: 1.15,
  ease: 'cubic-bezier(0.76, 0, 0.24, 1)',
  start: 85,
})

const SLATS = 7

/** The clip-path at the start and at the end. Both have the same number of points, so the browser can move between them. */
function clipOf(shape: Shape, direction: Direction): [string, string] {
  const sideways = direction === 'left' || direction === 'right'
  if (shape === 'circle') return ['circle(0% at 50% 50%)', 'circle(72% at 50% 50%)']
  if (shape === 'window') return ['inset(50% 50% 50% 50% round 80px)', 'inset(0% 0% 0% 0% round 0px)']
  if (shape === 'curtain') return [sideways ? 'inset(0% 50% 0% 50%)' : 'inset(50% 0% 50% 0%)', 'inset(0% 0% 0% 0%)']
  if (shape === 'side') {
    const covered = { up: '100% 0% 0% 0%', down: '0% 0% 100% 0%', left: '0% 0% 0% 100%', right: '0% 100% 0% 0%' }
    return [`inset(${covered[direction]})`, 'inset(0% 0% 0% 0%)']
  }
  // Points are drawn as if it opens to the right, and then turned.
  const polygon = (points: Array<[along: number, across: number]>) => `polygon(${points.map(([along, across]) => {
    const forward = direction === 'left' || direction === 'up' ? 100 - along : along
    return sideways ? `${forward}% ${across}%` : `${across}% ${forward}%`
  }).join(', ')})`
  if (shape === 'slant') {
    const edge = (at: number) => polygon([[-30, 0], [at, 0], [at - 30, 100], [-30, 100]])
    return [edge(0), edge(130)]
  }
  // One line around all slats. They end up overlapping a little, so no gaps show between them.
  const slats = (open: number) => polygon(Array.from({ length: SLATS }, (_, i): Array<[number, number]> => {
    const from = i * 100 / SLATS
    const to = from + open * 100.5 / SLATS
    return [[from, 0], [from, 100], [to, 100], [to, 0]]
  }).flat())
  return [slats(0), slats(1)]
}
const path = computed(() => clipOf(props.shape, props.direction))

const root = ref<HTMLElement>()
const clip = ref<HTMLElement>()
const content = ref<HTMLElement>()

// 'open' on the server, so the content is visible without JavaScript.
const state = ref<'covered' | 'playing' | 'open'>('open')
const { reduced } = useReducedMotion()

let stopWaiting: (() => void) | undefined
let animations: Animation[] = []

function stop(): void {
  stopWaiting?.()
  for (const animation of animations) animation.cancel()
  stopWaiting = undefined
  animations = []
}

/** Plays the reveal now, also when it has already played. */
function play(): void {
  stop()
  if (reduced.value || !clip.value || !content.value) {
    state.value = 'open'
    return
  }
  const timing: KeyframeAnimationOptions = {
    duration: props.duration * 1000,
    delay: props.delay * 1000,
    easing: CSS.supports('transition-timing-function', props.ease) ? props.ease : 'ease-in-out',
    fill: 'backwards',
  }
  const wipe = clip.value.animate({ clipPath: path.value }, timing)
  const settle = content.value.animate({ transform: [`scale(${props.scale})`, 'scale(1)'] }, timing)
  wipe.onfinish = () => { state.value = 'open' }
  animations = [wipe, settle]
  state.value = 'playing'
}

// Watches the root, which is never clipped: a fully clipped element does not
// count as visible.
function waitForScroll(): void {
  stop()
  if (!root.value) return
  state.value = 'covered'
  stopWaiting = whenReached(root.value, props.start, play)
}

// Keyboard focus must never land on something invisible.
function onFocus(): void {
  if (state.value === 'covered') play()
}

onMounted(() => {
  if (!reduced.value) waitForScroll()
})
onBeforeUnmount(stop)

watch(reduced, (isReduced) => {
  if (!isReduced) return
  stop()
  state.value = 'open'
})
watch(() => props.start, () => {
  if (state.value === 'covered') waitForScroll()
})
watch(() => [props.shape, props.direction, props.duration, props.delay, props.scale, props.ease], () => {
  if (state.value !== 'covered') play()
})

defineExpose({ play })
</script>

<template>
  <div ref="root" class="remco-clip-reveal" @focusin="onFocus">
    <div
      ref="clip"
      class="remco-clip-reveal__clip"
      :class="{ 'is-playing': state === 'playing' }"
      :style="state === 'covered' ? { clipPath: path[0] } : undefined"
    >
      <div ref="content" class="remco-clip-reveal__content">
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* The heights let the content fill the component when you give it a height. */
.remco-clip-reveal__clip,
.remco-clip-reveal__content {
  height: 100%;
}

/* clip-path hides the zoomed edges, but only this stops them widening the page. */
.is-playing {
  overflow: clip;
}

@media print {
  .remco-clip-reveal__clip {
    clip-path: none !important;
  }
}
</style>
