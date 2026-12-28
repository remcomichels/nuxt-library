<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Where the cards pile up: at the top of the screen or in the middle. */
  position?: 'center' | 'top'
  /** Distance between the top of the screen and the pile, in px. In the middle: the smallest distance. */
  top?: number
  /** Most cards in the pile at once. Older ones fade away. */
  visible?: number
  /** How much of each earlier card stays visible, in px. */
  offset?: number
  /** Space between the cards before they stack, in px. */
  gap?: number
  /** Size of a card with one card on top of it. Multiplied again for every next card. */
  scale?: number
  /** How much darker a card gets for every card on top of it, 0–1. */
  dim?: number
  /** Degrees a covered card twists, alternating left and right. */
  rotateZ?: number
}>(), {
  position: 'top',
  top: 80,
  visible: 3,
  offset: 16,
  gap: 24,
  scale: 0.94,
  dim: 0.25,
  rotateZ: 0,
})

interface Card {
  element: HTMLElement
  height: number
  /** Distance from the top of the list when nothing is stuck. */
  flow: number
  /** Distance from the top of the screen when stuck. */
  stick: number
}

const root = ref<HTMLElement>()
const { reduced } = useReducedMotion()
const raf = useRaf()

let cards: Card[] = []
/** Distance from the top of the screen to the first stuck card. */
let pileTop = 0
let lastTop: number | undefined
let removeFrame: (() => void) | undefined
let stop: (() => void) | undefined

/** The place of a card in the pile: from the last visible place on, new cards all stop there. */
const placeOf = (index: number) => Math.min(index, Math.max(1, props.visible) - 1)
const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** Measures the cards and lets the browser stick them. Runs on changes, not on scroll. */
function layout(): void {
  if (!root.value) return
  // clientHeight, unlike innerHeight, stays the same when a phone hides its address bar.
  const screen = document.documentElement.clientHeight
  const elements = [...root.value.children].filter(child => child instanceof HTMLElement)
  const heights = elements.map(element => element.offsetHeight)
  const pileHeight = Math.max(0, ...heights.map((height, index) => placeOf(index) * props.offset + height))
  // A pile too tall to centre stays at the top. A list that starts above the middle
  // piles up where it starts, otherwise the cards are pushed down before any scrolling.
  const listTop = root.value.getBoundingClientRect().top + window.scrollY
  pileTop = props.position === 'center'
    ? Math.max(props.top, Math.min(listTop, (screen - pileHeight) / 2))
    : props.top

  let flow = 0
  cards = elements.map((element, index) => {
    const height = heights[index]!
    // A card that doesn't fit sticks later, when its bottom edge is in view.
    const card = { element, height, flow, stick: Math.min(pileTop + placeOf(index) * props.offset, screen - height) }
    flow += height + props.gap
    return card
  })

  // A sticky card lets go when its bottom margin reaches the end of the list.
  // These margins make all cards let go together; the negative one on the next
  // card cancels it, so nothing moves in the page.
  const last = cards.at(-1)
  const pileBottom = last ? last.stick + last.height : 0
  let previousMargin = 0
  for (const { element, height, stick } of cards) {
    const margin = Math.max(0, pileBottom - stick - height)
    element.style.position = 'sticky'
    element.style.top = `${stick}px`
    element.style.marginTop = previousMargin ? `${-previousMargin}px` : ''
    element.style.marginBottom = margin ? `${margin}px` : ''
    previousMargin = margin
  }
  lastTop = undefined
  draw()
}

/** Shrinks and darkens every card by how far the later cards cover it. */
function draw(): void {
  if (!root.value) return
  const listTop = root.value.getBoundingClientRect().top
  if (listTop === lastTop) return
  lastTop = listTop

  // From the last card up, so `covered` counts the cards on top of each one.
  let covered = 0
  // How many places the pile has moved up, to make room for the new cards.
  let moved = 0
  for (let index = cards.length - 1; index >= 0; index--) {
    const card = cards[index]!
    paint(card, index, covered, moved)
    const below = cards[index - 1]
    if (!below) return
    // 0 when this card touches the bottom of the one below it, 1 when it is stuck.
    const start = below.stick + below.height
    const landed = clamp((start - listTop - card.flow) / Math.max(1, start - card.stick))
    covered += landed
    if (placeOf(index) < index) moved += landed
  }
}

function paint({ element, stick }: Card, index: number, covered: number, moved: number): void {
  const { style } = element
  if (covered === 0) {
    style.transform = style.filter = style.opacity = ''
    return
  }
  const twist = props.rotateZ * clamp(covered) * (index % 2 === 0 ? 1 : -1)
  // Shrink towards the visible top edge, which is lower down on very tall cards.
  style.transformOrigin = `50% ${pileTop + placeOf(index) * props.offset - stick}px`
  style.transform = `translateY(${-moved * props.offset}px) rotate(${twist}deg) scale(${props.scale ** covered})`
  style.filter = props.dim > 0 ? `brightness(${(1 - props.dim) ** covered})` : ''
  // Fades while the card that takes its place comes in.
  style.opacity = `${1 - clamp(covered - Math.max(1, props.visible) + 1)}`
}

function setRunning(running: boolean): void {
  removeFrame?.()
  removeFrame = running ? raf.add(draw) : undefined
  for (const { element } of cards) element.style.willChange = running ? 'transform, filter' : ''
}

/** Focus on a link inside a covered card? Scroll back to where that card is open. */
function uncover(event: FocusEvent): void {
  const target = event.target as HTMLElement
  const index = cards.findIndex(({ element }) => element.contains(target))
  const card = cards[index]
  const next = cards[index + 1]
  if (!root.value || !card || !next || !target.matches(':focus-visible')) return
  if (target.getBoundingClientRect().bottom <= next.element.getBoundingClientRect().top) return
  window.scrollBy({ top: root.value.getBoundingClientRect().top + card.flow - card.stick, behavior: 'instant' })
  target.scrollIntoView({ block: 'nearest', behavior: 'instant' })
}

function start(list: HTMLElement): void {
  const sizes = new ResizeObserver(layout)
  const observeSizes = () => {
    sizes.disconnect()
    for (const child of list.children) sizes.observe(child)
    // Content above the list can move it.
    sizes.observe(document.body)
    layout()
    setRunning(removeFrame !== undefined)
  }
  const children = new MutationObserver(observeSizes)
  const visibility = new IntersectionObserver(entries => setRunning(entries.at(-1)!.isIntersecting))

  observeSizes()
  children.observe(list, { childList: true })
  visibility.observe(list)
  window.addEventListener('resize', layout)
  list.addEventListener('focusin', uncover)

  stop = () => {
    sizes.disconnect()
    children.disconnect()
    visibility.disconnect()
    window.removeEventListener('resize', layout)
    list.removeEventListener('focusin', uncover)
    setRunning(false)
    for (const { element } of cards) {
      for (const property of ['position', 'top', 'margin-top', 'margin-bottom', 'transform', 'transform-origin', 'filter', 'opacity']) {
        element.style.removeProperty(property)
      }
    }
    cards = []
    stop = undefined
  }
}

onMounted(() => {
  watch(reduced, (value) => {
    stop?.()
    if (!value && root.value) start(root.value)
  }, { immediate: true })
})
watch(() => ({ ...props }), () => { if (stop) layout() }, { flush: 'post' })
onBeforeUnmount(() => stop?.())
</script>

<template>
  <div ref="root" class="remco-stacking-cards" :style="{ gap: `${gap}px` }">
    <slot />
  </div>
</template>

<style scoped>
/* No overflow here or on any parent: that would stop the cards from sticking. */
.remco-stacking-cards {
  display: flex;
  flex-direction: column;
}

.remco-stacking-cards > :deep(*) {
  flex-shrink: 0;
  box-sizing: border-box;
}
</style>
