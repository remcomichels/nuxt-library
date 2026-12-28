<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'

// A small scrollbar that floats over `target`. Put it at the end inside the
// target, so the wheel works on top of it too. It is only for the mouse: the
// target itself still scrolls with touch, the wheel and the keyboard.
const props = defineProps<{ target?: HTMLElement }>()

const track = useTemplateRef<HTMLElement>('track')
/** How much of the content you see, and how far it is scrolled. Both 0–1. */
const part = ref(1)
const place = ref(0)
const dragging = ref(false)
/** Where the mouse holds the thumb, as a part of the thumb. */
let grip = 0.5
let sizes: ResizeObserver | undefined

// Never too short to grab.
const thumb = computed(() => Math.max(0.16, part.value))

function read(): void {
  const { target } = props
  if (!target?.clientHeight) return
  const room = target.scrollHeight - target.clientHeight
  part.value = room > 1 ? target.clientHeight / target.scrollHeight : 1
  place.value = room > 1 ? Math.min(1, Math.max(0, target.scrollTop / room)) : 0
}

function watchContent(): void {
  sizes?.disconnect()
  if (!props.target) return
  for (const element of [props.target, ...props.target.children]) sizes?.observe(element)
}

function drag(event: PointerEvent): void {
  if (!dragging.value || !track.value || !props.target) return
  const { top, height } = track.value.getBoundingClientRect()
  const goal = ((event.clientY - top) / height - grip * thumb.value) / (1 - thumb.value)
  props.target.scrollTop = Math.min(1, Math.max(0, goal)) * (props.target.scrollHeight - props.target.clientHeight)
}

function press(event: PointerEvent): void {
  if (event.button !== 0 || !track.value) return
  // No text selection while dragging.
  event.preventDefault()
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  const { top, height } = track.value.getBoundingClientRect()
  const inThumb = ((event.clientY - top) / height - place.value * (1 - thumb.value)) / thumb.value
  // Next to the thumb: the middle of the thumb goes to the mouse.
  grip = inThumb >= 0 && inThumb <= 1 ? inThumb : 0.5
  dragging.value = true
  drag(event)
}

// The target only exists after the first render, so this waits for it.
watch(() => props.target, (target, _before, onCleanup) => {
  if (!target) return
  sizes = new ResizeObserver(read)
  const content = new MutationObserver(watchContent)
  target.addEventListener('scroll', read, { passive: true })
  content.observe(target, { childList: true })
  watchContent()
  onCleanup(() => {
    target.removeEventListener('scroll', read)
    sizes?.disconnect()
    content.disconnect()
  })
}, { immediate: true })
</script>

<template>
  <div class="middle" aria-hidden="true">
    <div
      v-show="part < 1" class="bar" :class="{ 'is-dragging': dragging }"
      @pointerdown="press" @pointermove="drag" @lostpointercapture="dragging = false"
    >
      <div ref="track" class="track">
        <div class="thumb" :style="{ height: `${thumb * 100}%`, top: `${place * (1 - thumb) * 100}%` }" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Stays in the middle while the rest scrolls. The bar hangs upwards from here,
   so it never makes the target longer. */
.middle {
  position: sticky;
  z-index: 1;
  bottom: calc(50% - 10vh - 8px);
  height: 0;
}

/* Wider than what you see, so it is easy to grab. */
.bar {
  position: absolute;
  bottom: 0;
  right: 0;
  display: flex;
  box-sizing: content-box;
  justify-content: flex-end;
  width: 24px;
  height: 20vh;
  padding: 8px 12px 8px 0;
  cursor: grab;
  touch-action: none;
}

.bar.is-dragging {
  cursor: grabbing;
}

.track {
  position: relative;
  width: 4px;
  height: 100%;
  border-radius: 99px;
  background: var(--remco-modal-cards-scrollbar-track, rgb(150 150 150 / 0.45));
  transition: width 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.thumb {
  position: absolute;
  left: 0;
  width: 100%;
  border-radius: inherit;
  background: var(--remco-modal-cards-scrollbar, light-dark(#0e0e0e, #f1f2ee));
}

.bar:hover .track,
.is-dragging .track {
  width: 10px;
}

/* On a touch screen you swipe the details, so it only shows where you are. */
@media (pointer: coarse) {
  .bar {
    pointer-events: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .track {
    transition: none;
  }
}
</style>
