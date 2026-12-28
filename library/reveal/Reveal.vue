<script setup lang="ts">
import { computed, Fragment, getCurrentInstance, onBeforeUnmount, onMounted, ref, Text, watch } from 'vue'
import type { VNode } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  from?: 'bottom' | 'top' | 'left' | 'right' | 'none'
  distance?: number
  blur?: number
  scale?: number
  rotate?: number
  flip?: number
  duration?: number
  delay?: number
  stagger?: number
  once?: boolean
  /** Plays when the top edge is this far down the screen, in % of its height. */
  start?: number
  tag?: string
}>(), {
  from: 'bottom',
  distance: 40,
  blur: 0,
  scale: 1,
  rotate: 0,
  flip: 0,
  duration: 0.9,
  delay: 0,
  stagger: 0,
  once: true,
  start: 90,
  tag: 'div',
})

// A very long list should not keep its last items hidden for ages.
const MAX_STAGGER = 2

const root = ref<HTMLElement>()
// 'shown' is the resting state, in which this component adds no styles at all.
const state = ref<'shown' | 'hidden' | 'moving'>('shown')
const { reduced } = useReducedMotion()

// The element already exists during setup when Vue takes over server HTML.
const hydrating = Boolean(getCurrentInstance()?.vnode.el)

const offset = computed(() => {
  const away = props.from === 'bottom' || props.from === 'right' ? props.distance : -props.distance
  if (props.from === 'none') return 'none'
  return props.from === 'left' || props.from === 'right' ? `${away}px 0` : `0 ${away}px`
})

let observer: IntersectionObserver | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let moved: HTMLElement[] = []

// The children move and the root stays put, so the root can be observed and can
// be your grid or flex container. Loose text can't move by itself: wrap it.
function hasText(nodes: VNode[] = []): boolean {
  return nodes.some(({ type, children }) =>
    type === Text ? String(children).trim() !== '' : type === Fragment && Array.isArray(children) && hasText(children as VNode[]))
}

function setState(next: typeof state.value): void {
  clearTimeout(timer)
  for (const child of moved) child.style.transitionDelay = ''
  moved = []
  state.value = next
}

function reveal(): void {
  if (state.value !== 'hidden' || !root.value) return
  stopChecking()
  setState('moving')
  moved = [...root.value.children] as HTMLElement[]
  let wait = 0
  moved.forEach((child, index) => {
    wait = props.delay + Math.min(index * props.stagger, MAX_STAGGER)
    child.style.transitionDelay = `${wait}s`
  })
  timer = setTimeout(setState, (wait + props.duration) * 1000 + 50, 'shown')
  if (props.once) observer?.disconnect()
}

// Runs on scroll, but only while the block is on screen and still hidden.
function check(): void {
  if (!root.value) return
  const reachedLine = root.value.getBoundingClientRect().top <= window.innerHeight * props.start / 100
  // The last block on a page may never get as high as the line.
  const atPageEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
  if (reachedLine || atPageEnd) reveal()
}

function startChecking(): void {
  // Capture also catches scrolling inside another element.
  window.addEventListener('scroll', check, { passive: true, capture: true })
  window.addEventListener('resize', check)
  check()
}

function stopChecking(): void {
  window.removeEventListener('scroll', check, { capture: true })
  window.removeEventListener('resize', check)
}

function onViewChange(entries: IntersectionObserverEntry[]): void {
  stopChecking()
  if (entries.at(-1)?.isIntersecting) {
    if (state.value === 'hidden') startChecking()
  } else if (!props.once) {
    setState('hidden')
  }
}

function observe(): void {
  observer?.disconnect()
  stopChecking()
  if (!root.value || reduced.value || (props.once && state.value !== 'hidden')) return
  observer?.observe(root.value)
}

/** Hide the content and let it come in again. */
function replay(): void {
  if (reduced.value) return
  setState('hidden')
  observe()
}

onMounted(() => {
  observer = new IntersectionObserver(onViewChange)
  // Server HTML that is on screen has already been seen: hiding it would flash.
  const alreadySeen = hydrating && root.value!.getBoundingClientRect().top < window.innerHeight
  if (!reduced.value && !alreadySeen) setState('hidden')
  observe()
})

watch([() => props.once, () => props.tag], observe, { flush: 'post' })
watch(reduced, () => {
  if (reduced.value) setState('shown')
  observe()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  stopChecking()
  setState('shown')
})

defineExpose({ replay })
</script>

<template>
  <component
    :is="tag"
    ref="root"
    class="remco-reveal"
    :data-state="state === 'shown' ? undefined : state"
    :class="[`is-from-${from}`, { 'has-blur': blur > 0, 'has-scale': scale !== 1, 'has-rotate': rotate !== 0, 'has-flip': flip !== 0 }]"
    :style="{ '--blur': `${blur}px`, '--scale': scale, '--rotate': `${rotate}deg`, '--flip': `${-flip}deg` }"
    @focusin="reveal"
  >
    <span v-if="hasText($slots.default?.())" class="text"><slot /></span>
    <slot v-else />
  </component>
</template>

<style scoped>
.text {
  display: block;
}

/* Only on screen, so everything is there on paper. */
@media screen {
  .remco-reveal[data-state='hidden']:deep(> *) {
    opacity: 0;
    translate: v-bind(offset);
    transition: none;
  }

  .has-blur[data-state='hidden']:deep(> *) {
    filter: blur(var(--blur));
  }

  .has-scale[data-state='hidden']:deep(> *) {
    scale: var(--scale);
  }

  /* Neighbours turn differently, like cards that are dealt. */
  .has-rotate[data-state='hidden']:deep(> *) {
    rotate: var(--rotate);
  }

  .has-rotate[data-state='hidden']:deep(> :nth-child(even)) {
    rotate: calc(var(--rotate) * -0.7);
  }

  .has-rotate[data-state='hidden']:deep(> :nth-child(3n)) {
    rotate: calc(var(--rotate) * 0.5);
  }

  .has-flip[data-state='hidden']:deep(> *) {
    transform: perspective(900px) rotateX(var(--flip));
    transform-origin: 50% 100%;
  }
}

/* Content waiting beside the page must not make it scroll sideways. Only then,
   because clipping also cuts off shadows. */
.remco-reveal.is-from-right[data-state] {
  overflow-x: clip;
}

.remco-reveal.is-from-left[data-state]:dir(rtl) {
  overflow-x: clip;
}

/* No end values: each child moves to its own opacity and position. */
.remco-reveal[data-state='moving']:deep(> *) {
  transition-property: opacity, translate, filter, scale, rotate, transform;
  transition-duration: v-bind('`${duration}s`');
  transition-timing-function: var(--remco-reveal-ease, cubic-bezier(0.22, 1, 0.36, 1));
}
</style>
