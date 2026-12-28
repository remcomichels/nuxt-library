<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'

type Effect = 'blur' | 'develop' | 'negative' | 'color' | 'light'

const props = withDefaults(defineProps<{
  /** How the image looks while it loads, and changes from when it is ready. */
  effect?: Effect
  /** Seconds the image takes to become normal. */
  duration?: number
  /** Blur at the start, in px. Only for the blur effect. */
  blur?: number
  /** Size at the start. 1 is no zoom. */
  scale?: number
  /** Any CSS easing. */
  ease?: string
  /** Starts when the top edge is this far down the screen, in % of its height. Until then the image waits in its look. */
  start?: number
}>(), {
  effect: 'blur',
  duration: 1.2,
  blur: 20,
  scale: 1.1,
  ease: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
  start: 75,
})

// From how it waits to the plain image. Every step has the same filters in the same order, so the browser can move between them.
const filters = computed<string[]>(() => {
  // A look that comes back in the list holds for a moment, or you would miss it.
  const pale = 'sepia(0.8) saturate(0.3) contrast(0.15) brightness(1.7)'
  const [negative, positive] = ['invert(1) saturate(0.5)', 'invert(0) saturate(1)']
  const gray = 'grayscale(1) contrast(1.15)'
  const dark = 'brightness(0.04) saturate(0.4)'
  return {
    blur: [`blur(${props.blur}px)`, 'blur(0px)'],
    // Pale paper, then the shapes in brown, then the colours.
    develop: [
      pale, pale,
      'sepia(0.7) saturate(0.6) contrast(0.7) brightness(1.25)',
      'sepia(0) saturate(1) contrast(1) brightness(1)',
    ],
    negative: [negative, negative, negative, positive, positive],
    color: [gray, gray, 'grayscale(0) contrast(1)'],
    // A little too bright for a moment, like a lamp that is switched on.
    light: [dark, dark, dark, 'brightness(1.35) saturate(1.1)', 'brightness(1) saturate(1)'],
  }[props.effect]
})

const { reduced } = useReducedMotion()
const root = ref<HTMLElement>()
const content = ref<HTMLElement>()
// 'server' until the component is mounted. 'server' and 'loading' have the look of the effect, in the CSS below.
const state = ref<'server' | 'loading' | 'shown'>('server')

let image: HTMLImageElement | null = null
let animation: Animation | undefined
let observer: MutationObserver | undefined
let frameId = 0
let reached = false
let stopWaiting: (() => void) | undefined

const findImage = () => content.value?.querySelector('img') ?? null

function reveal(): void {
  animation?.cancel()
  state.value = 'shown'
  // A failed image has no width: show its alt text right away.
  if (reduced.value || !image?.naturalWidth) return
  animation = content.value?.animate({
    filter: filters.value,
    transform: [`scale(${props.scale})`, 'scale(1)'],
  }, { duration: props.duration * 1000, easing: CSS.supports('transition-timing-function', props.ease) ? props.ease : 'ease-out' })
}

/** Both have to be true: the image is loaded, and you scrolled to it. */
function revealIfReady(loaded = !image || image.complete): void {
  if (state.value !== 'loading' || !loaded) return
  if (reached || reduced.value || !image?.naturalWidth) reveal()
}

function onSettled(event: Event): void {
  if (event.target === image) revealIfReady(true)
}

function waitForScroll(): void {
  stopWaiting?.()
  if (!root.value || reached) return
  stopWaiting = whenReached(root.value, props.start, () => {
    reached = true
    revealIfReady()
  })
}

function onChange(mutations: MutationRecord[]): void {
  const previous = image
  image = findImage()
  if (image === previous && mutations.every(({ type }) => type === 'childList')) return
  animation?.cancel()
  state.value = 'loading'
  // Browsers update `complete` just after `src` changes, so look one frame later.
  cancelAnimationFrame(frameId)
  frameId = requestAnimationFrame(() => revealIfReady())
}

onMounted(() => {
  if (!content.value) return
  image = findImage()
  // Already visible in full (JavaScript came late): don't start over.
  const { filter, transform } = getComputedStyle(content.value)
  const alreadySharp = /^(none|blur\(0px\))$/.test(filter) && (transform === 'none' || new DOMMatrix(transform).isIdentity)
  state.value = alreadySharp ? 'shown' : 'loading'
  // The load event of a cached image may have passed already.
  revealIfReady()
  waitForScroll()

  observer = new MutationObserver(onChange)
  observer.observe(content.value, { childList: true, subtree: true, attributeFilter: ['src', 'srcset'] })
})

watch(() => [props.effect, props.duration, props.blur, props.scale, props.ease], () => {
  if (state.value === 'shown') reveal()
})
watch(() => props.start, waitForScroll)
watch(reduced, (value) => {
  if (!value) return
  animation?.cancel()
  revealIfReady()
})

onBeforeUnmount(() => {
  stopWaiting?.()
  observer?.disconnect()
  cancelAnimationFrame(frameId)
  animation?.cancel()
})
</script>

<template>
  <!-- load and error don't bubble, so listen in the capture phase. -->
  <div ref="root" class="remco-image-reveal" :data-state="state" @load.capture="onSettled" @error.capture="onSettled">
    <div ref="content" class="remco-image-reveal__content">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.remco-image-reveal {
  display: block;
  overflow: hidden;
  background: var(--remco-image-reveal-background, transparent);
}

.remco-image-reveal__content {
  height: 100%;
}

/* No gap under the image. */
:slotted(img),
:slotted(picture) {
  display: block;
}

/* Without JavaScript, or with reduced motion, the image is simply visible. */
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  /* At once, without a transition: a fast image would show before the look is complete. */
  [data-state='server'] > .remco-image-reveal__content,
  [data-state='loading'] > .remco-image-reveal__content {
    filter: v-bind('filters[0]');
    transform: scale(v-bind(scale));
  }

  /* Safety net: if the JavaScript never arrives, show the image after 4 seconds. */
  [data-state='server'] > .remco-image-reveal__content {
    animation: remco-image-reveal-fallback 1s 4s forwards;
  }
}

@media print {
  .remco-image-reveal__content {
    filter: none !important;
    transform: none !important;
  }
}

@keyframes remco-image-reveal-fallback {
  to {
    filter: none;
    transform: none;
  }
}
</style>
