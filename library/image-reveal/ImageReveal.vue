<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Seconds the image takes to become sharp. */
  duration?: number
  /** Blur at the start, in px. */
  blur?: number
  /** Size at the start. 1 is no zoom. */
  scale?: number
  /** Any CSS easing. */
  ease?: string
}>(), {
  duration: 1.2,
  blur: 20,
  scale: 1.1,
  ease: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
})

const { reduced } = useReducedMotion()
const content = ref<HTMLElement>()
// 'server' until the component is mounted. 'server' and 'loading' are blurred, in the CSS below.
const state = ref<'server' | 'loading' | 'shown'>('server')

let image: HTMLImageElement | null = null
let animation: Animation | undefined
let observer: MutationObserver | undefined
let frameId = 0

const findImage = () => content.value?.querySelector('img') ?? null

function reveal(): void {
  animation?.cancel()
  state.value = 'shown'
  // A failed image has no width: show its alt text right away.
  if (reduced.value || !image?.naturalWidth) return
  animation = content.value?.animate([
    { filter: `blur(${props.blur}px)`, transform: `scale(${props.scale})` },
    { filter: 'blur(0px)', transform: 'scale(1)' },
  ], { duration: props.duration * 1000, easing: CSS.supports('transition-timing-function', props.ease) ? props.ease : 'ease-out' })
}

function revealIfLoaded(): void {
  if (state.value === 'loading' && (!image || image.complete)) reveal()
}

function onSettled(event: Event): void {
  if (event.target === image && state.value === 'loading') reveal()
}

function onChange(mutations: MutationRecord[]): void {
  const previous = image
  image = findImage()
  if (image === previous && mutations.every(({ type }) => type === 'childList')) return
  animation?.cancel()
  state.value = 'loading'
  // Browsers update `complete` just after `src` changes, so look one frame later.
  cancelAnimationFrame(frameId)
  frameId = requestAnimationFrame(revealIfLoaded)
}

onMounted(() => {
  if (!content.value) return
  image = findImage()
  // Already visible without blur (JavaScript came late): don't blur it again.
  const alreadySharp = /^(none|blur\(0px\))$/.test(getComputedStyle(content.value).filter)
  state.value = alreadySharp ? 'shown' : 'loading'
  // The load event of a cached image may have passed already.
  revealIfLoaded()

  observer = new MutationObserver(onChange)
  observer.observe(content.value, { childList: true, subtree: true, attributeFilter: ['src', 'srcset'] })
})

watch(() => [props.duration, props.blur, props.scale, props.ease], () => {
  if (state.value === 'shown') reveal()
})
watch(reduced, (value) => { if (value) animation?.cancel() })

onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frameId)
  animation?.cancel()
})
</script>

<template>
  <!-- load and error don't bubble, so listen in the capture phase. -->
  <div class="remco-image-reveal" :data-state="state" @load.capture="onSettled" @error.capture="onSettled">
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
  [data-state='server'] > .remco-image-reveal__content,
  [data-state='loading'] > .remco-image-reveal__content {
    filter: blur(v-bind('`${blur}px`'));
    transform: scale(v-bind(scale));
  }

  /* The old image blurs softly while its replacement loads. */
  [data-state='loading'] > .remco-image-reveal__content {
    transition: filter 0.3s, transform 0.3s;
  }

  /* Safety net: if the JavaScript never arrives, sharpen after 4 seconds. */
  [data-state='server'] > .remco-image-reveal__content {
    animation: remco-image-reveal-fallback 1s 4s forwards;
  }
}

@keyframes remco-image-reveal-fallback {
  to {
    filter: blur(0);
    transform: none;
  }
}
</style>
