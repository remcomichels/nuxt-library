<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'
import ScrollBar from './ScrollBar.vue'

const props = withDefaults(defineProps<{
  /** Name of the card for screen readers, used for the button and the dialog. */
  label: string
  /** Seconds to open or close. */
  duration?: number
  /** Any CSS easing. */
  ease?: string
  /** How much the page behind darkens, 0–1. */
  backdrop?: number
  /** How far the page behind goes out of focus, in px. */
  blur?: number
  /** Where the details open. */
  place?: 'center' | 'right' | 'bottom' | 'full'
  /** Largest width of the details, in px. */
  maxWidth?: number
  /** Rounding of the details, in px. The card keeps its own. */
  radius?: number
  /** Name of the close button for screen readers. */
  closeLabel?: string
}>(), {
  duration: 0.7,
  ease: 'cubic-bezier(0.32, 0.72, 0, 1)',
  backdrop: 0.75,
  blur: 0,
  place: 'center',
  maxWidth: 880,
  radius: 24,
  closeLabel: 'Close',
})

const card = ref<HTMLElement>()
const trigger = ref<HTMLElement>()
const dialog = ref<HTMLDialogElement>()
const shade = ref<HTMLElement>()
const veil = ref<HTMLElement>()
const panel = ref<HTMLElement>()
const closeButton = ref<HTMLElement>()
const details = ref<HTMLElement>()
const ghost = ref<HTMLElement>()

const state = ref<'closed' | 'open' | 'closing'>('closed')
/** Opened with the keyboard: then the close button shows that it has focus. */
const outlined = ref(false)
const { reduced } = useReducedMotion()

/** Only the corners that are not against the edge of the screen are round. */
const corners = computed(() => {
  const radius = `${props.radius}px`
  return { center: radius, right: `${radius} 0px 0px ${radius}`, bottom: `${radius} ${radius} 0px 0px`, full: '0px' }[props.place] ?? radius
})

let animations: Animation[] = []
/** How far open it was when the movement started, 0–1. */
let startedAt = 0
let unlockScroll: (() => void) | undefined

/** The panel's shape when it lies exactly on the card. Also puts a copy of the card in it. */
function placeOnCard(): Keyframe {
  const from = card.value!.getBoundingClientRect()
  const to = panel.value!.getBoundingClientRect()
  // One scale for width and height, so nothing stretches. What sticks out is clipped.
  const scale = Math.max(from.width / to.width, from.height / to.height)
  const side = (to.width - from.width / scale) / 2
  const bottom = to.height - from.height / scale
  const corner = parseFloat(getComputedStyle(card.value!.firstElementChild ?? card.value!).borderTopLeftRadius) || 0

  const copy = [...card.value!.childNodes].map(node => node.cloneNode(true))
  ghost.value!.replaceChildren(...copy)
  for (const image of ghost.value!.querySelectorAll('img')) {
    image.loading = 'eager'
    image.decoding = 'sync'
  }
  Object.assign(ghost.value!.style, {
    left: `${side}px`,
    width: `${card.value!.offsetWidth}px`,
    height: `${card.value!.offsetHeight}px`,
    transform: `scale(${from.width / card.value!.offsetWidth / scale})`,
  })
  return {
    transform: `translate(${from.left - side * scale - to.left}px, ${from.top - to.top}px) scale(${scale})`,
    clipPath: `inset(0px ${side}px ${bottom}px ${side}px round ${corner / scale}px)`,
  }
}

function move(opening: boolean): void {
  // Turning around halfway? Then continue from what is on screen now.
  const progress = animations[0]?.effect?.getComputedTiming().progress
  const goal = opening ? 1 : 0
  const position = progress == null ? 1 - goal : startedAt + (1 - goal - startedAt) * progress
  const parts = [panel, details, ghost, closeButton, shade, veil].map(part => part.value!)
  const current = parts.map((part) => {
    const { transform, clipPath, opacity } = getComputedStyle(part)
    return part === panel.value ? { transform, clipPath } : { opacity }
  })
  stopAnimations()

  // Hidden by a breakpoint, for example: there is nothing to grow from.
  if (reduced.value || !card.value!.offsetWidth) return settle()

  const onCard: Keyframe[] = [placeOnCard(), { opacity: 0 }, { opacity: 1 }, { opacity: 0 }, { opacity: 0 }, { opacity: 0 }]
  const open: Keyframe[] = [
    { transform: 'none', clipPath: `inset(0px round ${corners.value})` },
    { opacity: 1 }, { opacity: 0 }, { opacity: 1 }, { opacity: props.backdrop }, { opacity: 1 },
  ]
  // Which part of the way each one changes, from card (0) to details (1). The
  // details come in behind the copy of the card before that copy fades.
  const spans = [[0, 1], [0, 0.15], [0.15, 0.5], [0.6, 1], [0, 1], [0, 1]] as const

  startedAt = position
  const timing: KeyframeAnimationOptions = {
    duration: props.duration * 1000 * Math.max(0.4, Math.abs(goal - position)),
    easing: CSS.supports('transition-timing-function', props.ease) ? props.ease : 'ease-out',
    fill: 'both',
  }
  animations = parts.map((part, index) => {
    const [start, end] = spans[index]!
    const from = progress == null && opening ? onCard[index] : current[index]
    const to = opening ? open[index] : onCard[index]
    return part.animate([
      { ...from, offset: 0 },
      { ...from, offset: opening ? start : 1 - end },
      { ...to, offset: opening ? end : 1 - start },
      { ...to, offset: 1 },
    ], timing)
  })
  animations[0]!.onfinish = settle
}

function stopAnimations(): void {
  for (const animation of animations) animation.cancel()
  animations = []
}

/** Jumps to the end of the current movement. */
function settle(): void {
  stopAnimations()
  if (state.value !== 'closing') return
  state.value = 'closed'
  ghost.value?.replaceChildren()
  unlockScroll?.()
  // The browser gives focus back to the card.
  dialog.value?.close()
}

/** Stops the page from scrolling, while the space of its scrollbar stays reserved. */
function lockScroll(): () => void {
  const root = document.documentElement
  // The browser takes the page's overflow from <html>, or else from <body>.
  const page = getComputedStyle(root).overflow === 'visible' ? document.body : root
  const { overflow } = page.style
  const { scrollbarGutter, paddingRight } = root.style
  const width = root.offsetWidth
  if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable'
  page.style.overflow = 'hidden'
  // Older browsers don't know scrollbar-gutter, so the page got wider.
  const gained = root.offsetWidth - width
  if (gained > 0) root.style.paddingRight = `${gained}px`
  return () => {
    page.style.overflow = overflow
    Object.assign(root.style, { scrollbarGutter, paddingRight })
    unlockScroll = undefined
  }
}

function open(): void {
  if (state.value === 'open' || !dialog.value) return
  if (state.value === 'closed') {
    unlockScroll = lockScroll()
    // Focus returns to what had it, so the button needs it first. After a click
    // there is no outline on the close button, after a key press there is.
    outlined.value = trigger.value?.matches(':focus-visible') ?? false
    trigger.value?.focus({ preventScroll: true })
    dialog.value.showModal()
    details.value!.scrollTop = 0
  }
  state.value = 'open'
  move(true)
}

function close(): void {
  if (state.value !== 'open') return
  state.value = 'closing'
  move(false)
}

/** The browser can close a dialog by itself, for example with Escape pressed twice. */
function onNativeClose(): void {
  if (state.value === 'closed' || dialog.value?.open) return
  state.value = 'closing'
  settle()
}

function onCardClick(event: MouseEvent): void {
  // Links and buttons of your own inside the card keep working.
  const control = (event.target as Element).closest('a, button, input, select, textarea, label')
  if (!control || control === trigger.value) open()
}

// The second click of a double click on the card must not close it again.
function onBackdropClick(event: MouseEvent): void {
  if (event.detail < 2) close()
}

/** Click on the shrinking panel to open it again. */
function onPanelPress(event: MouseEvent): void {
  if (state.value === 'closing' && event.detail < 2) open()
}

// The place to shrink to has moved.
function onResize(): void {
  if (state.value === 'closing') settle()
}

watch(reduced, settle)
onMounted(() => window.addEventListener('resize', onResize))
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  stopAnimations()
  unlockScroll?.()
})

defineExpose({ open, close })
</script>

<template>
  <div class="remco-modal-cards">
    <div class="remco-modal-cards__box" @click="onCardClick">
      <div ref="card" class="remco-modal-cards__card" :class="{ 'is-away': state !== 'closed' }">
        <slot name="card" />
      </div>
      <!-- Lies over the card for the keyboard and screen readers. The mouse goes through it, so your hover effects work. -->
      <button ref="trigger" type="button" class="remco-modal-cards__trigger" :aria-label="label" aria-haspopup="dialog" />
    </div>

    <!-- data-lenis-prevent: smooth scrolling libraries leave the details alone. -->
    <dialog
      ref="dialog"
      class="remco-modal-cards__dialog"
      :class="[`is-${place}`, { 'is-closing': state === 'closing' }]"
      :aria-label="label"
      data-lenis-prevent
      @cancel.self.prevent="close"
      @close.self="onNativeClose"
    >
      <div ref="veil" class="remco-modal-cards__veil" :class="{ 'is-off': blur <= 0 }" :style="{ backdropFilter: `blur(${blur}px)` }" />
      <div ref="shade" class="remco-modal-cards__backdrop" :style="{ opacity: backdrop }" @click="onBackdropClick" />
      <div
        ref="panel"
        class="remco-modal-cards__panel"
        :style="{ maxWidth: place === 'full' ? 'none' : `${maxWidth}px`, clipPath: `inset(0px round ${corners})` }"
        @mousedown.left="onPanelPress"
      >
        <button ref="closeButton" type="button" class="remco-modal-cards__close" :class="{ 'is-quiet': !outlined }" :aria-label="closeLabel" @blur="outlined = true" @click="close">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M2.5 2.5l11 11m0-11l-11 11" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
        <div ref="details" class="remco-modal-cards__details">
          <slot :close="close" />
          <ScrollBar :target="details" />
        </div>
        <div ref="ghost" class="remco-modal-cards__ghost" aria-hidden="true" inert />
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.remco-modal-cards,
.remco-modal-cards__box,
.remco-modal-cards__card {
  height: 100%;
}

.remco-modal-cards__box {
  position: relative;
  cursor: pointer;
}

.remco-modal-cards__card.is-away {
  opacity: 0;
}

.remco-modal-cards__trigger {
  position: absolute;
  inset: 0;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  pointer-events: none;
}

.remco-modal-cards__trigger:focus-visible,
.remco-modal-cards__close:focus-visible {
  outline: 2px solid var(--remco-modal-cards-focus, currentColor);
  outline-offset: 4px;
}

/* Fills the screen, so the backdrop and the panel can move on their own. */
.remco-modal-cards__dialog {
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  margin: 0;
  padding: var(--remco-modal-cards-margin, clamp(12px, 3vw, 40px));
  overflow: hidden;
  border: 0;
  color: inherit;
  background: none;
}

.remco-modal-cards__dialog[open] {
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  place-items: center;
}

.remco-modal-cards__dialog::backdrop {
  display: none;
}

.remco-modal-cards__dialog.is-right[open] {
  place-items: stretch end;
  padding: 0;
}

.remco-modal-cards__dialog.is-bottom[open] {
  place-items: end center;
  padding-inline: 0;
  padding-bottom: 0;
}

.remco-modal-cards__dialog.is-full[open] {
  place-items: stretch;
  padding: 0;
}

.remco-modal-cards__veil {
  position: absolute;
  inset: 0;
}

.remco-modal-cards__veil.is-off {
  display: none;
}

.remco-modal-cards__backdrop {
  position: absolute;
  inset: 0;
  background: var(--remco-modal-cards-backdrop, #000);
}

.remco-modal-cards__panel {
  position: relative;
  display: flex;
  width: 100%;
  max-height: 100%;
  transform-origin: 0 0;
}

.remco-modal-cards__details {
  flex: 1;
  min-width: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  color: var(--remco-modal-cards-color, #f1f2ee);
  background: var(--remco-modal-cards-background, #171717);
}

/* ScrollBar replaces it. */
.remco-modal-cards__details::-webkit-scrollbar {
  display: none;
}

/* A press on the shrinking panel opens it again, instead of following a link. */
.is-closing .remco-modal-cards__details {
  pointer-events: none;
}

.remco-modal-cards__close {
  position: absolute;
  z-index: 1;
  top: 16px;
  right: 16px;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--remco-modal-cards-close-color, #f1f2ee);
  background: var(--remco-modal-cards-close-background, #171717);
  cursor: pointer;
}

.remco-modal-cards__close:focus-visible {
  outline-offset: -5px;
}

.remco-modal-cards__close.is-quiet {
  outline: none;
}

/* A copy of the card that fades into the details while the panel grows. */
.remco-modal-cards__ghost {
  position: absolute;
  top: 0;
  opacity: 0;
  transform-origin: 0 0;
  pointer-events: none;
}

/* Without JavaScript the details are simply part of the page. */
@media (scripting: none) {
  .remco-modal-cards__box {
    height: auto;
    cursor: auto;
  }

  .remco-modal-cards__dialog {
    position: static;
    display: block;
    height: auto;
    padding: 16px 0;
  }

  .remco-modal-cards__trigger,
  .remco-modal-cards__veil,
  .remco-modal-cards__backdrop,
  .remco-modal-cards__close {
    display: none;
  }
}
</style>
