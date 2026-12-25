<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Edge of the screen the bar sits on. */
  position?: 'top' | 'bottom'
  /** Seconds the bar needs to catch up with the scroll position. 0 = no delay. */
  smoothing?: number
  /** Height on the screen where content counts as read: 0 = top, 100 = bottom. */
  readingLine?: number
  /** Turn off to draw your own version with the slot's `progress`. */
  showBar?: boolean
}>(), {
  position: 'top',
  smoothing: 0.3,
  readingLine: 50,
  showBar: true,
})

defineSlots<{ default?: (props: { readonly progress: number }) => unknown }>()

const root = ref<HTMLElement>()
const fill = ref<HTMLElement>()
const progress = ref(0)
const visible = ref(false)

// A getter, so this component only renders again on scroll if the slot really
// reads `progress`. The bar itself is updated without rendering.
const slotProps = { get progress() { return progress.value } }

const raf = useRaf()
const { reduced } = useReducedMotion()
let target = 0
let stopGliding: (() => void) | undefined
let resizeObserver: ResizeObserver | undefined

const clamp = (value: number) => Math.min(1, Math.max(0, value))

function measure(): void {
  if (!root.value) return
  const screen = window.innerHeight
  const lastScroll = document.documentElement.scrollHeight - screen
  const { top, bottom, height } = root.value.getBoundingClientRect()

  if (height === 0) {
    // No content: follow the whole page.
    visible.value = true
    target = lastScroll > 0 ? clamp(window.scrollY / lastScroll) : 0
  } else {
    visible.value = bottom > 0 && top < screen
    // The scroll positions where the content's top and bottom cross the reading
    // line, limited to what the page can reach. So 0 and 1 are always reached.
    const line = screen * props.readingLine / 100
    const from = Math.max(0, window.scrollY + top - line)
    const to = Math.min(lastScroll, window.scrollY + bottom - line)
    target = to > from ? clamp((window.scrollY - from) / (to - from)) : 0
  }

  if (props.smoothing <= 0 || reduced.value || !visible.value) jump()
  else if (target !== progress.value) stopGliding ??= raf.add(glide)
}

function glide(_time: number, deltaTime: number): void {
  // After `smoothing` seconds, 95% of the distance is covered (e^-3 is 5%).
  progress.value += (target - progress.value) * (1 - Math.exp(-3 * deltaTime / (props.smoothing * 1000)))
  if (Math.abs(target - progress.value) < 0.0005) jump()
}

function jump(): void {
  stopGliding?.()
  stopGliding = undefined
  progress.value = target
}

watch([progress, fill], () => {
  if (fill.value) fill.value.style.transform = `scaleX(${progress.value})`
}, { flush: 'post' })

watch([() => props.readingLine, () => props.smoothing, reduced], measure)

onMounted(() => {
  window.addEventListener('scroll', measure, { passive: true })
  window.addEventListener('resize', measure)
  // Images or fonts that load later change the height of the page or content.
  resizeObserver = new ResizeObserver(measure)
  resizeObserver.observe(document.documentElement)
  if (root.value) resizeObserver.observe(root.value)
  measure()
  jump()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', measure)
  window.removeEventListener('resize', measure)
  resizeObserver?.disconnect()
  stopGliding?.()
})
</script>

<template>
  <div ref="root" class="remco-scroll-progress">
    <slot v-bind="slotProps" />
    <!-- Hidden from screen readers: they already announce the position in the page. -->
    <div
      v-if="showBar"
      class="remco-scroll-progress__bar"
      :class="[`is-${position}`, { 'is-visible': visible }]"
      aria-hidden="true"
    >
      <div ref="fill" class="remco-scroll-progress__fill" />
    </div>
  </div>
</template>

<style scoped>
.remco-scroll-progress__bar {
  position: fixed;
  left: 0;
  right: 0;
  z-index: var(--remco-scroll-progress-layer, 50);
  height: var(--remco-scroll-progress-size, 3px);
  background: var(--remco-scroll-progress-track, transparent);
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;
}

.is-visible {
  opacity: 1;
}

.is-top {
  top: 0;
}

.is-bottom {
  bottom: 0;
}

.remco-scroll-progress__fill {
  height: 100%;
  background: var(--remco-scroll-progress-color, currentColor);
  transform: scaleX(0);
  transform-origin: left;
}
</style>
