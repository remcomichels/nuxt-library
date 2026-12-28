<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useSlots, useTemplateRef, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** A filled dot, or a ring with a small point that sits exactly on the pointer. */
  look?: 'dot' | 'ring'
  size?: number
  hoverScale?: number
  /** Seconds the dot needs to catch up with the pointer. 0 follows it exactly. */
  smoothing?: number
  /** What the cursor leaves behind while it moves. */
  trail?: 'none' | 'line' | 'dots'
  /** Seconds of movement you see in the trail. */
  trailTime?: number
  /** Wraps around links and buttons instead of growing over them. */
  snap?: boolean
  /** How much the dot stretches when it moves fast, from 0 to 1. */
  stretch?: number
  hideNative?: boolean
  blend?: boolean
}>(), {
  look: 'dot',
  size: 16,
  hoverScale: 4,
  smoothing: 0.25,
  trail: 'none',
  trailTime: 0.4,
  snap: false,
  stretch: 0,
  hideNative: false,
  blend: true,
})

const INTERACTIVE = 'a[href], button, select, summary, label, input, [role="button"], [data-cursor]'
const NOT_TYPED_IN = ['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file', 'image']
const TEXT_FIELD = `textarea, input${NOT_TYPED_IN.map(type => `:not([type="${type}"])`).join('')}`
const WORD_PADDING = 18
const SNAP_PADDING = 8
const POINT = 6
const BEADS = 8

const { add } = useRaf()
const { reduced } = useReducedMotion()

// With content the cursor stays inside it, without content it covers the page.
const hasContent = Boolean(useSlots().default)

const root = useTemplateRef<HTMLElement>('root')
const layer = useTemplateRef<HTMLElement>('layer')
const follower = useTemplateRef<HTMLElement>('follower')
const shape = useTemplateRef<HTMLElement>('shape')
const point = useTemplateRef<HTMLElement>('point')
const trailPath = useTemplateRef<SVGPathElement>('trailPath')
const wordElement = useTemplateRef<HTMLElement>('wordElement')

const hasMouse = ref(false)
const enabled = computed(() => hasMouse.value && !reduced.value)

const visible = ref(false)
const active = ref(false)
const showWord = ref(false)
// Kept after leaving, so the word can fade out.
const word = ref('')
const wordDiameter = ref(0)

// The link or button it wraps around, and the size it needs for that.
let held: Element | null = null
const heldBox = ref<{ width: number, height: number, radius: number }>()

const dotStyle = computed(() => {
  let diameter = props.size
  if (active.value) diameter *= props.hoverScale
  if (showWord.value) diameter = Math.max(diameter, wordDiameter.value)
  const shown = visible.value ? 1 : 0
  // Scaling is the lightest. A ring would get a thicker line from it, and a button needs its own shape.
  if (props.look === 'dot' && !props.snap) {
    return { width: `${props.size}px`, height: `${props.size}px`, borderRadius: '50%', transform: `translate(-50%, -50%) scale(${shown * diameter / props.size})` }
  }
  const box = heldBox.value ?? { width: diameter, height: diameter, radius: diameter / 2 }
  return {
    width: `${box.width}px`,
    height: `${box.height}px`,
    borderRadius: `${box.radius}px`,
    transform: `translate(-50%, -50%) scale(${shown})`,
  }
})

watch(word, async () => {
  await nextTick()
  const element = wordElement.value
  if (element) wordDiameter.value = Math.hypot(element.offsetWidth, element.offsetHeight) + WORD_PADDING
})

const pointer = { x: 0, y: 0 }
const position = { x: 0, y: 0 }
let stopFrames: (() => void) | undefined

let squash = 0
let clock = 0
// Where the cursor was, newest first. The clock stands still while the cursor rests.
let history: { x: number, y: number, time: number }[] = []

function holdOnto(element: Element | null): void {
  held = element
  const box = element?.getBoundingClientRect()
  if (!element || !box?.width) {
    held = null
    heldBox.value = undefined
    return
  }
  const corner = getComputedStyle(element).borderTopLeftRadius
  const radius = parseFloat(corner) * (corner.endsWith('%') ? box.width / 100 : 1)
  const next = {
    width: box.width + SNAP_PADDING * 2,
    height: box.height + SNAP_PADDING * 2,
    radius: Math.min(radius, box.width / 2, box.height / 2) + SNAP_PADDING,
  }
  const now = heldBox.value
  if (now?.width !== next.width || now.height !== next.height || now.radius !== next.radius) heldBox.value = next
}

/** Where it goes: the pointer, or the middle of the button, a little towards the pointer. */
function destination(): { x: number, y: number } {
  if (!held) return pointer
  const box = held.getBoundingClientRect()
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  return { x: x + (pointer.x - x) * 0.06, y: y + (pointer.y - y) * 0.06 }
}

/** The place `age` seconds ago. */
function placeAt(age: number): { x: number, y: number } {
  const time = clock - age
  const older = history.findIndex(place => place.time <= time)
  if (older === -1) return history.at(-1) ?? position
  const [a, b] = [history[older]!, history[older - 1]]
  if (!b) return a
  const part = (time - a.time) / (b.time - a.time)
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part }
}

function drawTrail(origin: DOMRect): void {
  if (!trailPath.value) return
  const line = props.trail === 'line'
  const count = line ? Math.ceil(props.trailTime * 40) : BEADS
  const thickest = (props.look === 'ring' ? POINT : props.size) / 2
  let path = ''
  let previous: { x: number, y: number, radius: number } | undefined
  for (let index = 0; index <= count; index++) {
    const place = placeAt(index / count * props.trailTime)
    const next = { x: place.x - origin.left, y: place.y - origin.top, radius: thickest * (1 - index / (count + 1)) }
    const { x, y, radius } = next
    const length = previous ? Math.hypot(x - previous.x, y - previous.y) : 0
    if (previous && length < 0.01 && index < count) continue
    path += `M${(x - radius).toFixed(1)} ${y.toFixed(1)}a${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 0 ${(radius * 2).toFixed(2)} 0a${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 0 ${(-radius * 2).toFixed(2)} 0Z`
    if (line && previous && length >= 0.01) {
      // The piece between two circles. It turns the same way round as the circles, so overlaps stay filled.
      const across = { x: -(y - previous.y) / length, y: (x - previous.x) / length }
      const corner = (at: typeof next, side: number) => `${(at.x + across.x * at.radius * side).toFixed(1)} ${(at.y + across.y * at.radius * side).toFixed(1)}`
      path += `M${corner(previous, 1)}L${corner(next, 1)}L${corner(next, -1)}L${corner(previous, -1)}Z`
    }
    previous = next
  }
  trailPath.value.setAttribute('d', path)
}

function draw(): void {
  if (!layer.value || !follower.value) return
  // Usually 0,0. A parent with a transform moves the origin of position: fixed.
  const origin = layer.value.getBoundingClientRect()
  follower.value.style.transform = `translate3d(${position.x - origin.left}px, ${position.y - origin.top}px, 0)`
  if (point.value) point.value.style.transform = `translate3d(${pointer.x - origin.left}px, ${pointer.y - origin.top}px, 0)`
  if (shape.value) {
    const angle = Math.atan2(pointer.y - position.y, pointer.x - position.x)
    shape.value.style.transform = squash ? `rotate(${angle}rad) scale(${1 + squash * 1.2}, ${1 - squash * 0.4})` : ''
  }
  drawTrail(origin)
}

function rest(): void {
  stopFrames?.()
  stopFrames = undefined
}

function follow(_time: number, deltaTime: number): void {
  // After `smoothing` seconds, 95% of the distance is covered at any frame rate.
  const amount = props.smoothing > 0 ? 1 - Math.exp(-3 * deltaTime / (props.smoothing * 1000)) : 1
  if (held) holdOnto(held)
  const goal = destination()
  position.x += (goal.x - position.x) * amount
  position.y += (goal.y - position.y) * amount
  const distance = Math.hypot(goal.x - position.x, goal.y - position.y)
  const arrived = distance < 0.1
  if (arrived) Object.assign(position, goal)

  // The further behind, the longer the dot. Not around a button or a word.
  const longer = held || showWord.value ? 0 : props.stretch * (1 - Math.exp(-distance / 100))
  squash += (longer - squash) * (1 - Math.exp(-deltaTime / 40))
  if (longer < 0.002 && squash < 0.002) squash = 0

  let caughtUp = true
  if (props.trail !== 'none') {
    clock += deltaTime / 1000
    // The point of a ring is what draws, not the ring that comes after it.
    const { x, y } = props.look === 'ring' ? pointer : position
    history.unshift({ x, y, time: clock })
    const last = history.findIndex(place => place.time <= clock - props.trailTime)
    if (last !== -1) history.length = last + 1
    caughtUp = last !== -1 && history.every(place => Math.hypot(place.x - x, place.y - y) < 0.1)
  }
  if (arrived && squash === 0 && caughtUp) rest()
  draw()
}

function wake(): void {
  if (visible.value) stopFrames ??= add(follow)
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
    history = []
    squash = 0
    draw()
  }

  const label = target.closest<HTMLElement>('[data-cursor]')?.dataset.cursor?.trim()
  visible.value = true
  active.value = target.closest(INTERACTIVE) !== null
  showWord.value = Boolean(label)
  if (label) word.value = label
  holdOnto(props.snap && !label ? target.closest(INTERACTIVE) : null)
  wake()
}

function hide(): void {
  visible.value = false
  showWord.value = false
  holdOnto(null)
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
  // The button it holds moves along with the page.
  window.addEventListener('scroll', onScroll, { capture: true, passive: true })
}

function onScroll(): void {
  if (held) wake()
}

function stopListening(): void {
  area?.removeEventListener('pointermove', onPointer, { capture: true })
  area?.removeEventListener('pointerover', onPointer, { capture: true })
  area?.removeEventListener('pointerleave', hide)
  area?.removeEventListener('pointercancel', hide)
  window.removeEventListener('scroll', onScroll, { capture: true })
  area = null
  hide()
}

let mouseQuery: MediaQueryList | undefined
const updateHasMouse = () => { hasMouse.value = mouseQuery?.matches ?? false }

watch(() => [props.look, props.size, props.trail, props.trailTime, props.stretch], wake, { flush: 'post' })
watch(() => props.snap, (snaps) => {
  if (!snaps) holdOnto(null)
  wake()
})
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
    <div v-if="enabled" ref="layer" class="remco-cursor__layer" :class="{ 'is-blended': blend, 'is-ring': look === 'ring', 'is-shown': visible, 'has-word': showWord }" aria-hidden="true">
      <svg v-if="trail !== 'none'" class="remco-cursor__trail"><path ref="trailPath" /></svg>
      <div ref="follower" class="remco-cursor__follower">
        <div ref="shape" class="remco-cursor__shape"><div class="remco-cursor__dot" :style="dotStyle" /></div>
        <span ref="wordElement" class="remco-cursor__word" :class="{ 'is-shown': showWord }">{{ word }}</span>
      </div>
      <div v-if="look === 'ring'" ref="point" class="remco-cursor__point" />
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
  box-sizing: border-box;
  background: var(--dot);
  --ease: 0.4s cubic-bezier(0.2, 0.9, 0.25, 1);
  transition: transform var(--ease), width var(--ease), height var(--ease), border-radius var(--ease), background-color 0.2s;
}

.is-ring .remco-cursor__dot {
  border: var(--remco-cursor-ring-width, 1.5px) solid var(--dot);
}

.is-ring:not(.has-word) .remco-cursor__dot {
  background: transparent;
}

.remco-cursor__shape {
  position: absolute;
}

.remco-cursor__point {
  position: absolute;
  will-change: transform;
}

.remco-cursor__point::before {
  content: '';
  position: absolute;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dot);
  transform: translate(-50%, -50%) scale(0);
  transition: transform 0.2s;
}

.is-shown:not(.has-word) .remco-cursor__point::before {
  transform: translate(-50%, -50%);
}

.remco-cursor__trail {
  position: absolute;
  width: 1px;
  height: 1px;
  /* Many sites limit images to 100%, which is 0 here. Then nothing is drawn. */
  max-width: none;
  overflow: visible;
  fill: var(--remco-cursor-trail-color, var(--dot));
  opacity: 0;
  transition: opacity 0.2s;
}

.is-shown .remco-cursor__trail {
  opacity: 1;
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
