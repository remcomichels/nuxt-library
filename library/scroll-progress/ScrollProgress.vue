<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** A bar along an edge of the screen, a ring, or a large number. */
  look?: 'bar' | 'ring' | 'number'
  /** Edge of the screen the bar sits on. A ring or number sits in a corner: left is bottom left, the others are on the right. */
  position?: 'top' | 'bottom' | 'left' | 'right'
  /** Cuts the bar into this many pieces. */
  segments?: number
  /** Seconds the bar needs to catch up with the scroll position. 0 = no delay. */
  smoothing?: number
  /** Height on the screen where content counts as read: 0 = top, 100 = bottom. */
  readingLine?: number
  /** Turn off to draw your own version with the slot's `progress`. */
  showBar?: boolean
}>(), {
  look: 'bar',
  position: 'top',
  segments: 1,
  smoothing: 0.3,
  readingLine: 50,
  showBar: true,
})

defineSlots<{ default?: (props: { readonly progress: number }) => unknown }>()

const root = ref<HTMLElement>()
const fill = ref<HTMLElement>()
const text = ref<HTMLElement>()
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

watch([progress, fill, text, () => props.position], () => {
  if (text.value) text.value.textContent = `${Math.round(progress.value * 100)}%`
  if (!fill.value) return
  const upright = props.position === 'left' || props.position === 'right'
  if (props.look === 'ring') fill.value.style.setProperty('--progress', String(progress.value))
  else fill.value.style.transform = `${upright ? 'scaleY' : 'scaleX'}(${progress.value})`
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
      :class="[`is-${look}`, `is-${position}`, { 'is-visible': visible, 'is-cut': look === 'bar' && segments > 1 }]"
      :style="{ '--segments': segments }"
      aria-hidden="true"
    >
      <!-- The key gives each look a new element, without the styles of the last one. -->
      <div v-if="look !== 'number'" :key="look" ref="fill" class="remco-scroll-progress__fill" />
      <span v-if="look !== 'bar'" ref="text" class="remco-scroll-progress__text">0%</span>
    </div>
  </div>
</template>

<style scoped>
.remco-scroll-progress__bar {
  --thick: var(--remco-scroll-progress-size, 3px);
  --colour: var(--remco-scroll-progress-color, currentColor);
  --track: var(--remco-scroll-progress-track, transparent);
  position: fixed;
  z-index: var(--remco-scroll-progress-layer, 50);
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;
}

.is-visible {
  opacity: 1;
}

.is-bar {
  --along: to right;
  inset: 0;
  background: var(--track);
}

.is-bar.is-top {
  bottom: auto;
  height: var(--thick);
}

.is-bar.is-bottom {
  top: auto;
  height: var(--thick);
}

.is-bar.is-left {
  --along: to bottom;
  right: auto;
  width: var(--thick);
}

.is-bar.is-right {
  --along: to bottom;
  left: auto;
  width: var(--thick);
}

.is-cut {
  --gap: var(--remco-scroll-progress-gap, 6px);
  --piece: calc((100% + var(--gap)) / var(--segments));
  mask-image: repeating-linear-gradient(var(--along), #000 0 calc(var(--piece) - var(--gap)), transparent 0 var(--piece));
}

.is-ring,
.is-number {
  --corner: var(--remco-scroll-progress-corner, 64px);
  right: var(--remco-scroll-progress-margin, 24px);
  bottom: var(--remco-scroll-progress-margin, 24px);
  font-variant-numeric: tabular-nums;
}

.is-ring.is-top,
.is-number.is-top {
  top: var(--remco-scroll-progress-margin, 24px);
  bottom: auto;
}

.is-ring.is-left,
.is-number.is-left {
  right: auto;
  left: var(--remco-scroll-progress-margin, 24px);
}

.is-ring {
  display: grid;
  place-items: center;
  width: var(--corner);
  height: var(--corner);
  font-size: calc(var(--corner) * 0.24);
}

.is-ring > * {
  grid-area: 1 / 1;
}

.is-number {
  color: var(--colour);
  font-size: var(--corner);
  line-height: 0.8;
  letter-spacing: -0.04em;
}

.remco-scroll-progress__fill {
  width: 100%;
  height: 100%;
}

.is-bar > .remco-scroll-progress__fill {
  background: var(--colour);
  transform: scale(0);
  transform-origin: 0 0;
}

.is-ring > .remco-scroll-progress__fill {
  border-radius: 50%;
  background: conic-gradient(var(--colour) calc(var(--progress, 0) * 1turn), var(--track) 0);
  mask-image: radial-gradient(farthest-side, transparent calc(100% - var(--thick) - 0.5px), #000 calc(100% - var(--thick)));
}
</style>
