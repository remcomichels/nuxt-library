<script setup lang="ts">
// Draws one liquid shape behind a few elements. Where they come close they melt together, and
// what is in front of it (text, icons) stays sharp. Put it first inside a parent with
// `position: relative; isolation: isolate`, and make the elements' own background transparent
// once `ready` is true.
import { onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue'
import { useRaf } from './useRaf'
import { useReducedMotion } from './useReducedMotion'

const props = withDefaults(defineProps<{
  /** The elements that get a drop behind them, with their own size and round corners. */
  targets: () => (Element | null | undefined)[]
  /** How far away drops already reach for each other, in px. */
  softness?: number
  /** 0–1: how much a drop stretches while it moves. */
  stretch?: number
}>(), { softness: 8, stretch: 0.5 })

/** Keeps looking this long after the last change (ms), for transitions with a delay. */
const REST = 400
/** Off-screen it may finish a movement, for at most this long (ms). */
const AWAY = 3000
/** The steepness of the edge. Higher is sharper, but shows steps. */
const SHARP = 18
/** How dense the blur is at the edge. A little below the middle, or round drops would shrink. */
const EDGE = 0.42

interface Drop { x: number, y: number, speedX: number, speedY: number }

const svg = useTemplateRef<SVGSVGElement>('svg')
const shapes = useTemplateRef<SVGGElement>('shapes')
const filter = useTemplateRef<SVGFilterElement>('filter')
const id = useId()
const raf = useRaf()
const { reduced } = useReducedMotion()
const ready = ref(false)

const drops = new WeakMap<Element, Drop>()
let removeFrame: (() => void) | undefined
let onScreen = false
let still = 0
let away = 0
let before = ''

/** A corner in px. In a style it can also be a percentage. */
function cornerOf(element: Element, width: number, height: number): number {
  const corner = getComputedStyle(element).borderTopLeftRadius
  const size = Number.parseFloat(corner) || 0
  return Math.min(corner.endsWith('%') ? size / 100 * Math.min(width, height) : size, width / 2, height / 2)
}

function draw(_time = 0, deltaTime = 0): void {
  const parent = svg.value?.parentElement
  if (!svg.value || !shapes.value || !filter.value || !parent) return
  const origin = svg.value.getBoundingClientRect()
  // When a parent is scaled, the boxes are too, but the drawing scales by itself.
  const zoom = parent.offsetWidth > 0 ? parent.getBoundingClientRect().width / parent.offsetWidth || 1 : 1
  const elements = props.targets().filter(element => element instanceof Element)
  while (shapes.value.children.length < elements.length) shapes.value.append(document.createElementNS('http://www.w3.org/2000/svg', 'rect'))
  while (shapes.value.children.length > elements.length) shapes.value.lastElementChild!.remove()

  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  let now = ''
  for (const [index, element] of elements.entries()) {
    const box = element.getBoundingClientRect()
    const [width, height] = [box.width / zoom, box.height / zoom]
    const x = (box.left - origin.left) / zoom + width / 2
    const y = (box.top - origin.top) / zoom + height / 2
    const drop = drops.get(element) ?? { x, y, speedX: 0, speedY: 0 }
    const ease = 1 - Math.exp(-deltaTime / 40)
    if (deltaTime > 0) {
      drop.speedX += ((x - drop.x) / deltaTime - drop.speedX) * ease
      drop.speedY += ((y - drop.y) / deltaTime - drop.speedY) * ease
    }
    Object.assign(drop, { x, y })
    drops.set(element, drop)

    const speed = Math.hypot(drop.speedX, drop.speedY)
    const long = 1 + (reduced.value ? 0 : Math.min(0.6, speed * 0.45) * props.stretch)
    const turn = Math.atan2(drop.speedY, drop.speedX) * 180 / Math.PI
    const shape = shapes.value.children[index]!
    const transform = `translate(${x.toFixed(2)} ${y.toFixed(2)})${long > 1.002 ? ` rotate(${turn.toFixed(1)}) scale(${long.toFixed(3)} ${(1 / long).toFixed(3)}) rotate(${(-turn).toFixed(1)})` : ''}`
    // Blurring makes small round drops smaller and large ones a little larger. This puts that right.
    const short = Math.min(width, height)
    const grow = short > 0 ? Math.min(short / 4, props.softness ** 2 / short - props.softness * 0.2) : 0
    const values = { x: -width / 2 - grow, y: -height / 2 - grow, width: Math.max(0, width + grow * 2), height: Math.max(0, height + grow * 2), rx: Math.max(0, cornerOf(element, width, height) + grow) }
    for (const [name, value] of Object.entries(values)) shape.setAttribute(name, value.toFixed(2))
    shape.setAttribute('transform', transform)
    now += `${transform}${width}${height}`
    const reach = Math.max(width, height) * 0.8
    ;[left, top, right, bottom] = [Math.min(left, x - reach), Math.min(top, y - reach), Math.max(right, x + reach), Math.max(bottom, y + reach)]
  }
  if (elements.length > 0) {
    const room = props.softness * 3
    const area = { x: left - room, y: top - room, width: right - left + room * 2, height: bottom - top + room * 2 }
    for (const [name, value] of Object.entries(area)) filter.value.setAttribute(name, String(Math.round(value / 16) * 16))
  }

  still = now === before ? still + deltaTime : 0
  before = now
  away = onScreen ? 0 : away + deltaTime
  if (still > REST || away > AWAY) stop()
}

function wake(): void {
  still = 0
  if (!removeFrame && onScreen) removeFrame = raf.add(draw)
}

function stop(): void {
  away = 0
  removeFrame?.()
  removeFrame = undefined
}

/** Anything that can start a movement in the parent. */
const SIGNS = ['transitionrun', 'transitionstart', 'animationstart', 'pointerdown', 'pointerover', 'pointerout', 'focusin', 'focusout', 'input', 'click', 'keydown']
let sight: IntersectionObserver | undefined
let sizes: ResizeObserver | undefined
let parent: HTMLElement | null = null

onMounted(() => {
  parent = svg.value?.parentElement ?? null
  if (!parent) return
  draw()
  ready.value = true
  for (const sign of SIGNS) parent.addEventListener(sign, wake)
  sizes = new ResizeObserver(wake)
  sizes.observe(parent)
  sight = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)!.isIntersecting
    if (onScreen) wake()
  }, { rootMargin: '100px' })
  sight.observe(parent)
})
watch(() => ({ ...props }), wake, { flush: 'post' })

onBeforeUnmount(() => {
  stop()
  sight?.disconnect()
  sizes?.disconnect()
  for (const sign of SIGNS) parent?.removeEventListener(sign, wake)
})

defineExpose({ wake, ready })
</script>

<template>
  <svg ref="svg" class="remco-goo-layer" aria-hidden="true">
    <defs>
      <filter :id="id" ref="filter" filterUnits="userSpaceOnUse" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceAlpha" :stdDeviation="softness" result="soft" />
        <!-- Keeps what is dense enough. -->
        <feColorMatrix in="soft" :values="`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${SHARP} ${-SHARP * EDGE}`" result="shape" />
        <!-- The same shape, a pixel smaller: what lies between them is the line. -->
        <feColorMatrix in="soft" :values="`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${SHARP} ${-SHARP * (EDGE + 0.4 / softness)}`" result="inside" />
        <feFlood class="remco-goo-layer__fill" />
        <feComposite in2="shape" operator="in" result="body" />
        <feComposite in="shape" in2="inside" operator="out" result="rim" />
        <feFlood class="remco-goo-layer__edge" />
        <feComposite in2="rim" operator="in" result="line" />
        <feMerge>
          <feMergeNode in="body" />
          <feMergeNode in="line" />
        </feMerge>
      </filter>
    </defs>
    <g ref="shapes" :filter="`url(#${id})`" />
  </svg>
</template>

<style scoped>
.remco-goo-layer {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  max-width: none;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  will-change: transform;
}

.remco-goo-layer__fill {
  flood-color: var(--remco-gooey-fill, light-dark(#fff, #262624));
}

.remco-goo-layer__edge {
  flood-color: var(--remco-gooey-edge, light-dark(rgb(0 0 0 / 0.14), rgb(255 255 255 / 0.12)));
}
</style>
