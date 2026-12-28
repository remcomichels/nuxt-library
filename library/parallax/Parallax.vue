<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Travel in % of the frame's height, up and down from the centre. Negative: faster than the page. */
  amount?: number
  /** Horizontal moves the content sideways while you scroll down. */
  direction?: 'vertical' | 'horizontal'
  /** How much larger the content gets on its way up the screen, in %. Negative: it starts large and shrinks. */
  zoom?: number
  /** Every direct child is a layer. The first is the furthest away and moves the most, the last stays with the page. */
  layers?: boolean
  /** Seconds the content takes to catch up with the scroll. 0 = locked to it. */
  smoothing?: number
}>(), {
  amount: 5,
  direction: 'vertical',
  zoom: 0,
  layers: false,
  smoothing: 0,
})

const frame = useTemplateRef<HTMLElement>('frame')
const content = useTemplateRef<HTMLElement>('content')
const { reduced } = useReducedMotion()
const raf = useRaf()

// Scaling by 2% adds 1% of spare height above and 1% below: exactly the travel.
const scale = computed(() => 1 + Math.abs(props.amount) * 2 / 100)

let observer: IntersectionObserver | undefined
let removeFrame: (() => void) | undefined
let visible = false
let progress = 0

/** 0 = the frame is about to enter at the bottom of the screen, 1 = it just left at the top. */
function scrollProgress(): number {
  const { top, height } = frame.value!.getBoundingClientRect()
  return Math.min(1, Math.max(0, (window.innerHeight - top) / (window.innerHeight + height)))
}

function update(_time: number, deltaTime: number): void {
  const target = scrollProgress()
  // After `smoothing` seconds, 95% of the distance is covered at any frame rate.
  const step = props.smoothing > 0 ? 1 - Math.exp(-3 * deltaTime / (props.smoothing * 1000)) : 1
  progress += (target - progress) * step
  move()
}

function move(): void {
  const { style, children } = content.value!
  const place = (percent: number) => props.direction === 'horizontal' ? `${percent.toFixed(3)}%` : `0 ${percent.toFixed(3)}%`
  const travel = (progress * 2 - 1) * props.amount
  if (props.zoom !== 0) {
    const zoomed = Math.abs(props.zoom) / 100 * (props.zoom > 0 ? progress : 1 - progress)
    style.scale = String(scale.value * (1 + zoomed))
  }
  if (!props.layers) {
    style.translate = place(travel)
    return
  }
  const last = Math.max(1, children.length - 1)
  // The layers are inside the scaled content, so their travel is scaled too.
  for (const [index, layer] of [...children].entries()) (layer as HTMLElement).style.translate = place(travel * (1 - index / last) / scale.value)
}

function reset(): void {
  if (!content.value) return
  for (const element of [content.value, ...content.value.children] as HTMLElement[]) element.style.translate = element.style.scale = ''
}

function start(): void {
  if (removeFrame || !visible || reduced.value) return
  content.value!.style.willChange = 'translate'
  progress = scrollProgress()
  removeFrame = raf.add(update)
}

function stop(): void {
  removeFrame?.()
  removeFrame = undefined
  if (content.value) content.value.style.willChange = ''
}

watch(reduced, (isReduced) => {
  if (!isReduced) return start()
  stop()
  reset()
})

watch([() => props.direction, () => props.zoom, () => props.layers], reset, { flush: 'post' })

onMounted(() => {
  // The margin puts the content in place just before the frame scrolls into view.
  observer = new IntersectionObserver((entries) => {
    visible = entries.at(-1)!.isIntersecting
    if (visible) start()
    else stop()
  }, { rootMargin: '100px 0px' })
  observer.observe(frame.value!)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  visible = false
  stop()
})
</script>

<template>
  <div ref="frame" class="remco-parallax">
    <div ref="content" class="remco-parallax__content" :class="{ 'is-layered': layers }">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.remco-parallax {
  position: relative;
  overflow: hidden;
}

/* Fills a frame with a fixed height or aspect-ratio; otherwise the content sets the height. */
.remco-parallax__content {
  height: 100%;
}

/* In CSS, so the server HTML already has the right size and nothing jumps on load. */
@media (prefers-reduced-motion: no-preference) {
  .remco-parallax__content {
    scale: v-bind(scale);
  }
}

.is-layered > :slotted(*) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

:slotted(img),
:slotted(video),
:slotted(picture),
:slotted(picture img) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
