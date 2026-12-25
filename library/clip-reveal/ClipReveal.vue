<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'

type Direction = 'up' | 'down' | 'left' | 'right'

const props = withDefaults(defineProps<{
  /** The way the opening moves: 'up' starts at the bottom, 'right' starts at the left. */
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
  direction: 'up',
  duration: 1,
  delay: 0,
  scale: 1.15,
  ease: 'cubic-bezier(0.76, 0, 0.24, 1)',
  start: 85,
})

// How much is cut off at the start: top, right, bottom, left.
const COVERED: Record<Direction, string> = {
  up: 'inset(100% 0% 0% 0%)',
  down: 'inset(0% 0% 100% 0%)',
  left: 'inset(0% 0% 0% 100%)',
  right: 'inset(0% 100% 0% 0%)',
}
const OPEN = 'inset(0% 0% 0% 0%)'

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
  const wipe = clip.value.animate({ clipPath: [COVERED[props.direction], OPEN] }, timing)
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
watch(() => [props.direction, props.duration, props.delay, props.scale, props.ease], () => {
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
      :style="state === 'covered' ? { clipPath: COVERED[direction] } : undefined"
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
