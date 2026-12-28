<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useToast } from './useToast'
import type { ToastItem } from './useToast'

const props = withDefaults(defineProps<{
  /** The corner or edge of the screen where messages appear. */
  position?: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right'
  /** Seconds until a message closes by itself. 0 stays until closed. */
  duration?: number
  /** Most messages on screen at once. The others wait. */
  visible?: number
  /** Space between the messages when they are fanned out, in px. */
  gap?: number
  /** Always fanned out, instead of a pile that opens when you point at it. */
  expand?: boolean
  /** What a message looks like. */
  look?: 'card' | 'pill' | 'glass' | 'color'
  /** Show the close button. Without it, the button only appears with keyboard focus. */
  closeButton?: boolean
  /** Key that moves the focus to the messages, and back. Empty turns it off. */
  hotkey?: string
  /** Name of the close button for screen readers. */
  closeLabel?: string
  /** Name of the group of messages for screen readers. */
  label?: string
}>(), {
  position: 'bottom-right',
  duration: 5,
  visible: 3,
  gap: 12,
  expand: false,
  look: 'card',
  closeButton: true,
  hotkey: 'F8',
  closeLabel: 'Close',
  label: 'Messages',
})

/** How far each message sticks out from behind the one in front, in px. */
const PEEK = 10
/** A longer drag than this closes the message, in px. A quick flick can be shorter. */
const SWIPE = 60

const { toasts, dismiss } = useToast()
const list = ref<HTMLElement>()
const elements = new Map<string, HTMLElement>()
const heights = reactive<Record<string, number>>({})
const mounted = ref(false)
const hovered = ref(false)
const focused = ref(false)
const tabHidden = ref(false)

// Empty until mounted, so the page matches the server HTML.
const shown = computed(() => mounted.value ? toasts.value.slice(0, props.visible) : [])
const busy = computed(() => hovered.value || focused.value)
const open = computed(() => props.expand || busy.value)
const paused = computed(() => busy.value || tabHidden.value)
const atTop = computed(() => props.position.startsWith('top'))

const pile = computed(() => {
  const front = heights[shown.value[0]?.id ?? ''] ?? 0
  let size = 0
  const cards = shown.value.map((toast, index) => {
    const height = heights[toast.id]
    const y = open.value ? size : index * PEEK
    size += (height ?? 0) + props.gap
    return {
      toast,
      style: {
        '--y': `${atTop.value ? y : -y}px`,
        '--depth': open.value ? 0 : index,
        'scale': open.value ? 1 : 1 - index * 0.05,
        'zIndex': 100 - index,
        // In the pile all messages are as high as the front one, so none sticks out below it.
        'height': height && `${open.value ? height : front}px`,
      },
    }
  })
  return { cards, height: open.value ? size - props.gap : front + Math.max(0, cards.length - 1) * PEEK }
})

/* ---------- Closing by itself ---------- */

interface Timer { id?: number, since: number, left: number, ring?: Animation }
const timers = new Map<ToastItem, Timer>()

function updateTimers(): void {
  const now = performance.now()
  for (const [toast, timer] of timers) {
    if (timer.id) {
      clearTimeout(timer.id)
      timer.id = undefined
      // At least a second when paused, so it doesn't close right after the pointer leaves.
      timer.left = Math.max(paused.value ? 1000 : 0, timer.left - (now - timer.since))
      timer.ring?.pause()
    }
    if (toasts.value.includes(toast)) continue
    timer.ring?.cancel()
    timers.delete(toast)
  }
  if (paused.value) return

  for (const toast of shown.value) {
    const total = (toast.duration ?? props.duration) * 1000
    if (toast.type === 'loading' || !(total > 0 && total < Infinity)) continue
    const timer = timers.get(toast) ?? { since: now, left: total }
    timer.since = now
    timer.id = window.setTimeout(dismiss, timer.left, toast.id)
    timer.ring?.cancel()
    timer.ring = elements.get(toast.id)?.querySelector('.remco-toast__ring')?.animate(
      { strokeDashoffset: [Math.max(0, 1 - timer.left / total), 1] },
      { duration: timer.left, fill: 'forwards' },
    )
    timers.set(toast, timer)
  }
}

function restartTimers(): void {
  for (const timer of timers.values()) {
    clearTimeout(timer.id)
    timer.ring?.cancel()
  }
  timers.clear()
}

watch([shown, paused], updateTimers, { flush: 'post' })
watch(() => props.duration, () => {
  restartTimers()
  updateTimers()
}, { flush: 'post' })

/* ---------- Reading aloud ---------- */

// Separate live regions with only text. They are on the page before the first
// message, because a screen reader ignores a region that arrives together with its text.
const spoken = ref<{ id: number, text: string, urgent: boolean }[]>([])
const announced = new WeakSet<ToastItem>()
const speechTimers = new Set<number>()
let spokenCount = 0

function later(callback: () => void, delay: number): void {
  const timer = window.setTimeout(() => {
    speechTimers.delete(timer)
    callback()
  }, delay)
  speechTimers.add(timer)
}

function announce(): void {
  if (!mounted.value) return
  for (const toast of [...toasts.value].reverse()) {
    if (announced.has(toast)) continue
    announced.add(toast)
    const action = toast.action && [toast.action.label, props.hotkey].filter(Boolean).join(': ')
    const line = {
      id: ++spokenCount,
      text: [toast.title, toast.text, action].filter(Boolean).join('. '),
      urgent: toast.type === 'error',
    }
    // The regions may just have moved into a dialog. Give the screen reader time to notice.
    later(() => spoken.value.push(line), 100)
    later(() => { spoken.value = spoken.value.filter(({ id }) => id !== line.id) }, 5000)
  }
}

watch([toasts, mounted], announce)

/* ---------- On top of everything ---------- */

// The list is a popover, so it lies above the page without a z-index. A modal
// dialog makes everything outside it unusable, so then the list moves into it.
const dialog = shallowRef<HTMLElement | null>(null)
let removal: MutationObserver | undefined

function findDialog(): void {
  if (!list.value?.showPopover) return
  const dialogs = [...document.querySelectorAll<HTMLElement>('dialog:modal')]
  dialog.value = document.activeElement?.closest<HTMLElement>('dialog:modal') ?? dialogs.at(-1) ?? null
}

function showList(): void {
  if (shown.value.length > 0 && list.value?.showPopover && !list.value.matches(':popover-open')) list.value.showPopover()
}

/** Something else opened or closed. The last one to open is on top, so open again after it. */
function onToggle(event: Event): void {
  if (event.target instanceof Element && event.target.matches('.remco-toast__list')) return
  const previous = dialog.value
  findDialog()
  if (dialog.value !== previous || (event as ToggleEvent).newState !== 'open' || shown.value.length === 0) return
  list.value?.hidePopover?.()
  showList()
}

watch(shown, findDialog)
watch([shown, dialog], showList, { flush: 'post' })
watch(dialog, (element) => {
  removal?.disconnect()
  if (element) removal?.observe(document.body, { childList: true, subtree: true })
})

/* ---------- Focus ---------- */

/** Where the focus was before it came to the messages. */
let origin: HTMLElement | null = null

function returnFocus(): void {
  if (origin?.isConnected) origin.focus({ preventScroll: true })
  else (document.activeElement as HTMLElement | null)?.blur()
}

function onFocusin(event: FocusEvent): void {
  if (!focused.value) origin = event.relatedTarget as HTMLElement | null
  focused.value = true
}

function onFocusout(event: FocusEvent): void {
  // When the whole window loses the focus, activeElement stays the same.
  const next = (event.relatedTarget ?? document.activeElement) as Element
  focused.value = Boolean(list.value?.contains(next))
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.hotkey || event.key !== props.hotkey || shown.value.length === 0) return
  event.preventDefault()
  if (focused.value) returnFocus()
  else elements.get(shown.value[0]!.id)?.focus()
}

// A message with the focus closes: go to its neighbour, or back to the page.
watch(shown, (now, before) => {
  const index = before.findIndex(({ id }) => elements.get(id)?.contains(document.activeElement))
  if (index >= 0 && !now.some(({ id }) => id === before[index]!.id)) {
    const next = now[Math.min(index, now.length - 1)]
    if (next) elements.get(next.id)?.focus()
    else returnFocus()
  }
  if (now.length === 0) hovered.value = focused.value = false
}, { flush: 'post' })

function act(toast: ToastItem): void {
  dismiss(toast.id)
  toast.action?.onClick()
}

/* ---------- Pointer ---------- */

let drag: { element: HTMLElement, pointer: number, x: number, y: number, time: number, axis?: 'x' | 'y', distance: number } | undefined

function onPointerdown(event: PointerEvent): void {
  if (drag?.element.isConnected || event.button !== 0 || (event.target as Element).closest('button')) return
  const element = event.currentTarget as HTMLElement
  element.setPointerCapture(event.pointerId)
  drag = { element, pointer: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, distance: 0 }
}

function onPointermove(event: PointerEvent): void {
  if (drag?.pointer !== event.pointerId) return
  const x = event.clientX - drag.x
  const y = event.clientY - drag.y
  if (!drag.axis) {
    if (Math.hypot(x, y) < 6) return
    drag.axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y'
    drag.element.dataset.dragged = ''
  }
  // Sideways or towards the edge. The other way it hardly moves.
  const outwards = drag.axis === 'x' || y < 0 === atTop.value
  drag.distance = drag.axis === 'x' ? x : outwards ? y : y * 0.1
  drag.element.style.setProperty(`--drag-${drag.axis}`, `${drag.distance}px`)
}

function onPointerup(event: PointerEvent, id?: string): void {
  if (drag?.pointer !== event.pointerId) return
  const { element, axis, distance, time } = drag
  drag = undefined
  delete element.dataset.dragged
  if (!axis) return
  const length = Math.abs(distance)
  const outwards = axis === 'x' || distance < 0 === atTop.value
  if (id && outwards && (length > SWIPE || (length > 15 && length / (event.timeStamp - time) > 0.5))) {
    // Leave in the direction of the swipe.
    element.style.setProperty('--out-x', axis === 'x' ? `${Math.sign(distance) * 100}%` : '0%')
    element.style.setProperty('--out-y', axis === 'y' ? `${Math.sign(distance) * 100}%` : '0%')
    dismiss(id)
  } else {
    element.style.removeProperty(`--drag-${axis}`)
  }
}

/** A finger can't hover: touching the pile opens it, touching something else closes it. */
function onTouch(event: PointerEvent): void {
  if (event.pointerType === 'touch') hovered.value = shown.value.length > 0 && Boolean(list.value?.contains(event.target as Node))
}

function onHover(event: PointerEvent, value: boolean): void {
  if (event.pointerType !== 'touch') hovered.value = value
}

/* ---------- Coming and going ---------- */

let sizes: ResizeObserver | undefined

function onEnter(item: Element): void {
  const element = item as HTMLElement
  elements.set(element.dataset.id!, element)
  sizes?.observe(element.firstElementChild!)
}

function onLeft(item: Element): void {
  const { id } = (item as HTMLElement).dataset
  sizes?.unobserve(item.firstElementChild!)
  if (elements.get(id!) === item) {
    elements.delete(id!)
    delete heights[id!]
  }
  if (elements.size === 0) list.value?.hidePopover?.()
}

function onVisibility(): void {
  tabHidden.value = document.visibilityState === 'hidden'
}

onMounted(() => {
  sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const { id } = (target.parentElement as HTMLElement).dataset
      if (target.isConnected && elements.get(id!) === target.parentElement) heights[id!] = (target as HTMLElement).offsetHeight
    }
  })
  removal = new MutationObserver(() => { if (!dialog.value?.isConnected) findDialog() })
  document.addEventListener('visibilitychange', onVisibility)
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('pointerdown', onTouch, true)
  // These events don't bubble, but they can be caught on the way down.
  document.addEventListener('toggle', onToggle, true)
  document.addEventListener('close', onToggle, true)
  onVisibility()
  findDialog()
  mounted.value = true
})

onBeforeUnmount(() => {
  if (focused.value) returnFocus()
  restartTimers()
  speechTimers.forEach(timer => clearTimeout(timer))
  sizes?.disconnect()
  removal?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('pointerdown', onTouch, true)
  document.removeEventListener('toggle', onToggle, true)
  document.removeEventListener('close', onToggle, true)
})
</script>

<template>
  <div class="remco-toast">
    <Teleport :to="dialog" :disabled="!dialog">
      <div class="remco-toast__spoken" role="status" aria-live="polite" aria-atomic="false">
        <p v-for="line in spoken.filter(({ urgent }) => !urgent)" :key="line.id">{{ line.text }}</p>
      </div>
      <div class="remco-toast__spoken" role="alert" aria-live="assertive" aria-atomic="false">
        <p v-for="line in spoken.filter(({ urgent }) => urgent)" :key="line.id">{{ line.text }}</p>
      </div>

      <!-- aria-live="off" is the default, but dialogs of UI libraries only leave elements with aria-live alone. -->
      <section
        ref="list"
        class="remco-toast__list"
        popover="manual"
        aria-live="off"
        :aria-label="hotkey ? `${label} (${hotkey})` : label"
        :data-position="position"
        :data-look="look"
        :data-open="open || undefined"
        @focusin="onFocusin"
        @focusout="onFocusout"
        @pointerenter="onHover($event, true)"
        @pointerleave="onHover($event, false)"
      >
        <TransitionGroup
          tag="ol"
          name="remco-toast"
          class="remco-toast__pile"
          :style="{ height: `${pile.height}px` }"
          @before-enter="onEnter"
          @after-leave="onLeft"
        >
          <!-- mousedown.prevent: a click never takes the focus away from the page. -->
          <li
            v-for="({ toast, style }, index) in pile.cards"
            :key="toast.id"
            class="remco-toast__item"
            tabindex="-1"
            :style="style"
            :data-id="toast.id"
            :data-type="toast.type"
            :data-front="index === 0 || undefined"
            @mousedown.prevent
            @keydown.esc.prevent.stop="dismiss(toast.id)"
            @pointerdown="onPointerdown"
            @pointermove="onPointermove"
            @pointerup="onPointerup($event, toast.id)"
            @pointercancel="onPointerup($event)"
          >
            <div class="remco-toast__card">
              <svg v-if="toast.type" :key="toast.type" class="remco-toast__icon" viewBox="0 0 22 22" aria-hidden="true">
                <template v-if="toast.type === 'loading'">
                  <circle class="remco-toast__track" cx="11" cy="11" r="9" />
                  <path class="remco-toast__spinner" d="M11 2a9 9 0 0 1 9 9" />
                </template>
                <template v-else>
                  <circle v-if="toast.type === 'success'" class="remco-toast__shape" cx="11" cy="11" r="11" />
                  <path v-else-if="toast.type === 'warning'" class="remco-toast__shape" d="M9.3 1.9a2 2 0 0 1 3.4 0l8.6 15.6a2 2 0 0 1-1.7 3H2.4a2 2 0 0 1-1.7-3Z" />
                  <path v-else class="remco-toast__shape" d="M6.6 0h8.8L22 6.6v8.8L15.4 22H6.6L0 15.4V6.6Z" />
                  <path
                    class="remco-toast__mark"
                    pathLength="1"
                    :d="toast.type === 'success' ? 'M6.4 11.4l3.2 3.2 6.2-6.8' : toast.type === 'warning' ? 'M11 7v6M11 16.4v.6' : 'M11 5.6v7M11 15.8v.6'"
                  />
                </template>
              </svg>
              <div class="remco-toast__content">
                <div class="remco-toast__words">
                  <p class="remco-toast__title">{{ toast.title }}</p>
                  <p v-if="toast.text" class="remco-toast__text">{{ toast.text }}</p>
                </div>
                <button v-if="toast.action" type="button" class="remco-toast__action" @click="act(toast)">
                  {{ toast.action.label }}
                </button>
              </div>
              <button
                type="button"
                class="remco-toast__close"
                :class="{ 'is-hidden': !closeButton }"
                :aria-label="closeLabel"
                @click="dismiss(toast.id)"
              >
                <!-- The ring runs out in the time that is left. -->
                <svg viewBox="0 0 28 28" aria-hidden="true">
                  <circle class="remco-toast__ring" cx="14" cy="14" r="12.5" pathLength="1" transform="rotate(-90 14 14)" />
                  <path d="M10.5 10.5l7 7M17.5 10.5l-7 7" />
                </svg>
              </button>
            </div>
          </li>
        </TransitionGroup>
      </section>
    </Teleport>
  </div>
</template>

<style scoped>
.remco-toast {
  display: contents;
}

.remco-toast__spoken {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Also undoes the browser's own look of a popover. */
.remco-toast__list {
  --away: 1;
  --paper: var(--remco-toast-background, light-dark(#fff, #f6f2e9));
  --ink: var(--remco-toast-color, #161512);
  position: fixed;
  inset: auto;
  bottom: calc(var(--remco-toast-margin, clamp(16px, 4vw, 24px)) + env(safe-area-inset-bottom, 0px));
  z-index: 9999;
  width: min(var(--remco-toast-width, 380px), 100vw - 2 * var(--remco-toast-margin, clamp(16px, 4vw, 24px)));
  height: auto;
  margin: 0;
  padding: 0;
  overflow: visible;
  border: 0;
  background: none;
  color: var(--ink);
  font-size: var(--remco-toast-font-size, 15px);
  line-height: 1.35;
  text-align: left;
}

.remco-toast__list[data-position^='top'] {
  --away: -1;
  top: calc(var(--remco-toast-margin, clamp(16px, 4vw, 24px)) + env(safe-area-inset-top, 0px));
  bottom: auto;
}

.remco-toast__list[data-position$='left'] {
  left: var(--remco-toast-margin, clamp(16px, 4vw, 24px));
}

.remco-toast__list[data-position$='right'] {
  right: var(--remco-toast-margin, clamp(16px, 4vw, 24px));
}

.remco-toast__list[data-position$='center'] {
  right: 0;
  left: 0;
  margin-inline: auto;
}

.remco-toast__pile {
  position: relative;
  margin: 0;
  padding: 0;
  list-style: none;
}

.remco-toast__item {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  margin: 0;
  overflow: hidden;
  border-radius: var(--remco-toast-radius, 16px);
  /* Deeper in the pile is a little darker. */
  background: color-mix(in srgb, #000 calc(var(--depth) * 9%), var(--paper));
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.08), 0 2px 6px rgb(0 0 0 / 0.08), 0 18px 40px -12px rgb(0 0 0 / 0.35);
  translate: var(--drag-x, 0px) calc(var(--y) + var(--drag-y, 0px));
  /* The edge that sticks out of the pile stays in place while the message shrinks. */
  transform-origin: 50% 0;
  transition:
    translate 0.6s cubic-bezier(0.2, 0.9, 0.25, 1),
    scale 0.6s cubic-bezier(0.2, 0.9, 0.25, 1),
    height 0.6s cubic-bezier(0.2, 0.9, 0.25, 1),
    background-color 0.6s ease,
    opacity 0.35s ease;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}

[data-position^='top'] .remco-toast__item {
  top: 0;
  bottom: auto;
  transform-origin: 50% 100%;
}

/* At the top, a long shadow would fall on the message below. */
[data-position^='top'] .remco-toast__item:not(:last-child) {
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.08), 0 2px 6px rgb(0 0 0 / 0.08);
}

.remco-toast__item[data-dragged] {
  transition-duration: 0s;
}

.remco-toast__item[data-front] {
  --out-y: calc(var(--away) * (100% + var(--remco-toast-margin, clamp(16px, 4vw, 24px))));
}

/* The front message comes from the edge and goes back to it. The others fade where they are. */
.remco-toast-enter-from,
.remco-toast-leave-to {
  opacity: 0;
  translate: calc(var(--drag-x, 0px) + var(--out-x, 0%)) calc(var(--y) + var(--drag-y, 0px) + var(--out-y, 0%));
}

.remco-toast-enter-from[data-front] {
  opacity: 1;
}

.remco-toast-leave-active {
  transition-duration: 0.4s, 0.4s, 0.4s, 0.4s, 0.3s;
  pointer-events: none;
}

.remco-toast__card {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 16px 14px 16px 18px;
  transition: opacity 0.3s ease;
}

/* In the pile only the front message is readable. */
.remco-toast__list:not([data-open]) .remco-toast__item:not([data-front]) .remco-toast__card {
  opacity: 0;
}

.remco-toast__icon {
  flex: none;
  width: 22px;
  height: 22px;
  margin-top: 3px;
  overflow: visible;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2.2;
}

.remco-toast__shape {
  fill: var(--remco-toast-error, #c9341c);
  transform-origin: 11px 11px;
  animation: remco-toast-pop 0.5s 0.1s cubic-bezier(0.3, 1.5, 0.5, 1) backwards;
}

[data-type='success'] .remco-toast__shape {
  fill: var(--remco-toast-success, #1c7a4c);
}

[data-type='warning'] .remco-toast__shape {
  fill: var(--remco-toast-warning, #a85f00);
}

.remco-toast__mark {
  stroke: var(--paper);
  stroke-dasharray: 1;
  animation: remco-toast-draw 0.4s 0.35s ease-out backwards;
}

.remco-toast__track,
.remco-toast__spinner {
  stroke: currentColor;
}

.remco-toast__track {
  opacity: 0.18;
}

.remco-toast__spinner {
  transform-origin: 11px 11px;
  animation: remco-toast-spin 0.9s linear infinite;
}

/* The button sits next to the words, or below them when they need the space. */
.remco-toast__content {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 10px 14px;
  align-items: center;
  min-width: 0;
  min-height: 28px;
}

.remco-toast__words {
  flex: 1 1 160px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.remco-toast__title,
.remco-toast__text {
  margin: 0;
}

.remco-toast__title {
  font-weight: 600;
  letter-spacing: -0.01em;
}

.remco-toast__text {
  margin-top: 2px;
  opacity: 0.72;
}

.remco-toast__action,
.remco-toast__close {
  flex: none;
  margin: 0;
  border: 0;
  font: inherit;
  cursor: pointer;
}

.remco-toast__action {
  padding: 6px 14px;
  border-radius: 99px;
  background: var(--ink);
  color: var(--paper);
  font-weight: 600;
  transition: opacity 0.2s ease;
}

.remco-toast__close {
  position: relative;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 50%;
  background: none;
  color: inherit;
  transition: background-color 0.2s ease;
}

/* A larger area to tap than you see. */
.remco-toast__close::after {
  position: absolute;
  inset: -8px;
  content: '';
}

.remco-toast__close.is-hidden:not(:focus-visible) {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.remco-toast__close svg {
  display: block;
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.6;
}

.remco-toast__close .remco-toast__ring {
  opacity: 0.45;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  stroke-linecap: butt;
}

@media (hover: hover) {
  .remco-toast__action:hover {
    opacity: 0.8;
  }

  .remco-toast__close:hover {
    background: color-mix(in srgb, currentColor 12%, transparent);
  }
}

.remco-toast__item:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -5px;
}

.remco-toast__action:focus-visible,
.remco-toast__close:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

@keyframes remco-toast-pop {
  from { scale: 0; }
}

@keyframes remco-toast-draw {
  from { stroke-dashoffset: 1; }
}

@keyframes remco-toast-spin {
  to { rotate: 1turn; }
}

@media (prefers-reduced-motion: reduce) {
  .remco-toast__item {
    transition: opacity 0.2s ease;
  }

  .remco-toast-enter-from[data-front] {
    opacity: 0;
  }

  .remco-toast-enter-from,
  .remco-toast-leave-to {
    translate: var(--drag-x, 0px) calc(var(--y) + var(--drag-y, 0px));
  }

  .remco-toast__icon * {
    animation: none;
  }

  .remco-toast__ring {
    display: none;
  }
}

/* ---------- Other looks ---------- */

/* As wide as its text, with everything on one line when that fits. */
[data-look='pill'] .remco-toast__item {
  width: fit-content;
  max-width: 100%;
  margin-inline: auto;
  border-radius: var(--remco-toast-radius, 28px);
}

[data-look='pill'][data-position$='left'] .remco-toast__item {
  margin-left: 0;
}

[data-look='pill'][data-position$='right'] .remco-toast__item {
  margin-right: 0;
}

[data-look='pill'] .remco-toast__card {
  gap: 10px;
  align-items: center;
  padding: 9px 10px 9px 14px;
}

[data-look='pill'] .remco-toast__card:has(.is-hidden) {
  padding-right: 18px;
}

[data-look='pill'] .remco-toast__icon {
  margin-top: 0;
}

[data-look='pill'] .remco-toast__words {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: wrap;
  column-gap: 8px;
}

[data-look='pill'] .remco-toast__text {
  margin-top: 0;
}

[data-look='glass'] {
  --paper: var(--remco-toast-background, light-dark(rgb(255 255 255 / 0.55), rgb(52 52 48 / 0.55)));
  --ink: var(--remco-toast-color, light-dark(#161512, #fbfaf6));
}

[data-look='glass'] .remco-toast__item {
  box-shadow: inset 0 0 0 1px light-dark(rgb(255 255 255 / 0.6), rgb(255 255 255 / 0.16)), inset 0 1px 0 light-dark(rgb(255 255 255 / 0.8), rgb(255 255 255 / 0.2)), 0 18px 40px -12px light-dark(rgb(0 0 0 / 0.3), rgb(0 0 0 / 0.5));
  backdrop-filter: blur(20px) saturate(1.6);
}

[data-look='glass'] .remco-toast__shape {
  fill: var(--remco-toast-error, light-dark(#b52a14, #ff8a75));
}

[data-look='glass'] [data-type='success'] .remco-toast__shape {
  fill: var(--remco-toast-success, light-dark(#17663f, #6fdca4));
}

[data-look='glass'] [data-type='warning'] .remco-toast__shape {
  fill: var(--remco-toast-warning, light-dark(#8a4d00, #ffc266));
}

[data-look='glass'] .remco-toast__mark {
  stroke: light-dark(#fff, #1c1c1a);
}

[data-look='glass'] .remco-toast__action {
  color: light-dark(#fff, #1c1c1a);
}

[data-look='color'] {
  --paper: var(--remco-toast-background, #35332d);
  --ink: var(--remco-toast-color, #fff);
}

[data-look='color'] [data-type='success'] {
  --paper: var(--remco-toast-success, #1c7a4c);
}

[data-look='color'] [data-type='warning'] {
  --paper: var(--remco-toast-warning, #a85f00);
}

[data-look='color'] [data-type='error'] {
  --paper: var(--remco-toast-error, #c9341c);
}

[data-look='color'] .remco-toast__item .remco-toast__shape {
  fill: var(--ink);
}

[data-look='color'] .remco-toast__text {
  opacity: 0.9;
}

/* High contrast mode leaves out shadows and backgrounds. */
@media (forced-colors: active) {
  .remco-toast__item {
    border: 1px solid;
  }

  .remco-toast__action {
    border: 1px solid;
  }
}
</style>
