<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useSlots, useTemplateRef, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  size?: number
  hoverScale?: number
  /** Seconds the dot needs to catch up with the pointer. 0 follows it exactly. */
  smoothing?: number
  hideNative?: boolean
  blend?: boolean
}>(), {
  size: 16,
  hoverScale: 4,
  smoothing: 0.25,
  hideNative: false,
  blend: true,
})

const INTERACTIVE = 'a[href], button, select, summary, label, input, [role="button"], [data-cursor]'
const NOT_TYPED_IN = ['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file', 'image']
const TEXT_FIELD = `textarea, input${NOT_TYPED_IN.map(type => `:not([type="${type}"])`).join('')}`
const WORD_PADDING = 18

const { add } = useRaf()
const { reduced } = useReducedMotion()

// With content the cursor stays inside it, without content it covers the page.
const hasContent = Boolean(useSlots().default)

const root = useTemplateRef<HTMLElement>('root')
const layer = useTemplateRef<HTMLElement>('layer')
const follower = useTemplateRef<HTMLElement>('follower')
const wordElement = useTemplateRef<HTMLElement>('wordElement')

const hasMouse = ref(false)
const enabled = computed(() => hasMouse.value && !reduced.value)

const visible = ref(false)
const active = ref(false)
const showWord = ref(false)
// Kept after leaving, so the word can fade out.
const word = ref('')
const wordDiameter = ref(0)

const scale = computed(() => {
  if (!visible.value) return 0
  if (!active.value) return 1
  return showWord.value ? Math.max(props.hoverScale, wordDiameter.value / props.size) : props.hoverScale
})

watch(word, async () => {
  await nextTick()
  const element = wordElement.value
  if (element) wordDiameter.value = Math.hypot(element.offsetWidth, element.offsetHeight) + WORD_PADDING
})

const pointer = { x: 0, y: 0 }
const position = { x: 0, y: 0 }
let stopFrames: (() => void) | undefined

function draw(): void {
  if (!layer.value || !follower.value) return
  // Usually 0,0. A parent with a transform moves the origin of position: fixed.
  const origin = layer.value.getBoundingClientRect()
  follower.value.style.transform = `translate3d(${position.x - origin.left}px, ${position.y - origin.top}px, 0)`
}

function rest(): void {
  stopFrames?.()
  stopFrames = undefined
}

function follow(_time: number, deltaTime: number): void {
  // After `smoothing` seconds, 95% of the distance is covered at any frame rate.
  const amount = props.smoothing > 0 ? 1 - Math.exp(-3 * deltaTime / (props.smoothing * 1000)) : 1
  position.x += (pointer.x - position.x) * amount
  position.y += (pointer.y - position.y) * amount
  if (Math.hypot(pointer.x - position.x, pointer.y - position.y) < 0.1) {
    Object.assign(position, pointer)
    rest()
  }
  draw()
}

function onPointer(event: PointerEvent): void {
  const target = event.target
  if (event.pointerType === 'touch' || !(target instanceof Element)) return

  // Step aside for text fields, iframes (they swallow pointer events) and
  // content that has a cursor of its own.
  const owner = target.closest('.remco-cursor')
  if (
    owner !== (hasContent ? root.value : null)
    || target.closest(TEXT_FIELD)
    || (target instanceof HTMLElement && target.isContentEditable)
    || target.tagName === 'IFRAME'
    // A modal dialog is drawn above everything, so also above the dot.
    || !(target.closest('dialog:modal')?.contains(layer.value ?? null) ?? true)
  ) return hide()

  pointer.x = event.clientX
  pointer.y = event.clientY
  // Appear at the pointer instead of flying in from where it was last seen.
  if (!visible.value) {
    Object.assign(position, pointer)
    draw()
  }
  stopFrames ??= add(follow)

  const label = target.closest<HTMLElement>('[data-cursor]')?.dataset.cursor?.trim()
  visible.value = true
  active.value = target.closest(INTERACTIVE) !== null
  showWord.value = Boolean(label)
  if (label) word.value = label
}

function hide(): void {
  visible.value = false
  showWord.value = false
  rest()
}

let area: HTMLElement | null = null

function listen(): void {
  area = hasContent ? root.value : document.documentElement
  // pointerover also fires when the page scrolls under a pointer that rests.
  area?.addEventListener('pointermove', onPointer, { capture: true, passive: true })
  area?.addEventListener('pointerover', onPointer, { capture: true, passive: true })
  area?.addEventListener('pointerleave', hide)
  area?.addEventListener('pointercancel', hide)
}

function stopListening(): void {
  area?.removeEventListener('pointermove', onPointer, { capture: true })
  area?.removeEventListener('pointerover', onPointer, { capture: true })
  area?.removeEventListener('pointerleave', hide)
  area?.removeEventListener('pointercancel', hide)
  area = null
  hide()
}

let mouseQuery: MediaQueryList | undefined
const updateHasMouse = () => { hasMouse.value = mouseQuery?.matches ?? false }

watch(enabled, on => on ? listen() : stopListening(), { flush: 'post' })

onMounted(() => {
  mouseQuery = window.matchMedia('(hover: hover) and (pointer: fine)')
  mouseQuery.addEventListener('change', updateHasMouse)
  updateHasMouse()
})

onBeforeUnmount(() => {
  mouseQuery?.removeEventListener('change', updateHasMouse)
  stopListening()
})
</script>

<template>
  <!-- The native cursor is only hidden while ours is showing, so there is always one. -->
  <div
    ref="root"
    class="remco-cursor"
    :class="{ 'is-page': !hasContent, 'hides-native': hideNative && visible }"
  >
    <slot />
    <div v-if="enabled" ref="layer" class="remco-cursor__layer" :class="{ 'is-blended': blend }" aria-hidden="true">
      <div ref="follower" class="remco-cursor__follower">
        <div
          class="remco-cursor__dot"
          :style="{ width: `${size}px`, height: `${size}px`, transform: `translate(-50%, -50%) scale(${scale})` }"
        />
        <span ref="wordElement" class="remco-cursor__word" :class="{ 'is-shown': showWord }">{{ word }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.remco-cursor.is-page {
  display: contents;
}

.remco-cursor.hides-native,
.remco-cursor.hides-native :deep(*) {
  cursor: none !important;
}

/* Page-wide: no class on <html> to clean up, it ends when the component does. */
:global(:root:has(.remco-cursor.is-page.hides-native)),
:global(:root:has(.remco-cursor.is-page.hides-native) *) {
  cursor: none !important;
}

/* The blend mode has to be on the fixed element: it can't look outside it. */
.remco-cursor__layer {
  position: fixed;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  z-index: var(--remco-cursor-z-index, 9999);
  pointer-events: none;
  --dot: var(--remco-cursor-color, #ff6a3d);
}

.remco-cursor__layer.is-blended {
  mix-blend-mode: difference;
  --dot: var(--remco-cursor-color, #fff);
}

.remco-cursor__follower {
  position: absolute;
  will-change: transform;
}

.remco-cursor__dot {
  position: absolute;
  border-radius: 50%;
  background: var(--dot);
  transition: transform 0.4s cubic-bezier(0.2, 0.9, 0.25, 1);
}

.remco-cursor__word {
  position: absolute;
  width: max-content;
  max-width: 8em;
  transform: translate(-50%, -50%) scale(0.6);
  color: var(--remco-cursor-text-color, #000);
  font-size: var(--remco-cursor-font-size, 14px);
  font-weight: 500;
  line-height: 1.15;
  text-align: center;
  overflow-wrap: anywhere;
  opacity: 0;
  transition: opacity 0.15s, transform 0.4s cubic-bezier(0.2, 0.9, 0.25, 1);
}

.remco-cursor__word.is-shown {
  opacity: 1;
  transform: translate(-50%, -50%);
}
</style>
