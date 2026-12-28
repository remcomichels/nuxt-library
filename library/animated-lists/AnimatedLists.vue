<script setup lang="ts">
// Under its own name, Vue has a shortcut for TransitionGroup on the server. That
// gives other HTML than in the browser, for example for an empty list.
import { onBeforeUnmount, TransitionGroup as Group, watch } from 'vue'
import type { VNode } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** The side new items come from. */
  from?: 'bottom' | 'top' | 'left' | 'right' | 'none'
  /** How far new items travel, in px. */
  distance?: number
  /** Size of an item when it starts to arrive or has just left. */
  scale?: number
  /** How far out of focus an item is when it starts to arrive or has just left, in px. */
  blur?: number
  /** Seconds. Items that leave are faster. */
  duration?: number
  /** Seconds between one item and the next when several arrive or change places. */
  stagger?: number
  ease?: string
  tag?: string
}>(), {
  from: 'bottom',
  distance: 24,
  scale: 0.94,
  blur: 0,
  duration: 0.7,
  stagger: 0.04,
  ease: 'cubic-bezier(0.22, 1, 0.36, 1)',
  tag: 'ul',
})

// In a very long list the last items should not have to wait for ages.
const MAX_STAGGER = 0.5
const LEAVE_SPEED = 0.6

/** Where an item is and what it looks like, just before the list changes. */
interface Look {
  x: number
  y: number
  width: string
  height: string
  opacity: string
  filter: string
  scale: string
  translate: string
}

const { reduced } = useReducedMotion()
const running = new Set<Animation>()
const leaving = new WeakSet<Element>()
let looks = new Map<Element, Look>()
/** Items that come back while their old element was still leaving. */
let returning = new Map<Element, Look>()
let replaced: Look | undefined

// Nobody sees a hidden tab, and there the browser would never finish the animations.
const still = () => reduced.value || document.hidden

function animate(element: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions, done?: () => void): void {
  const animation = element.animate(keyframes, {
    duration: props.duration * 1000,
    easing: CSS.supports('transition-timing-function', props.ease) ? props.ease : 'ease-out',
    ...options,
  })
  running.add(animation)
  animation.onfinish = () => {
    running.delete(animation)
    done?.()
  }
}

/** Runs before every change, while the items are still in their old places. */
function measure({ el }: VNode): void {
  looks = new Map()
  returning = new Map()
  replaced = undefined
  for (const child of (el as HTMLElement).children as HTMLCollectionOf<HTMLElement>) {
    const { width, height, opacity, filter, scale, translate } = getComputedStyle(child)
    looks.set(child, { x: child.offsetLeft, y: child.offsetTop, width, height, opacity, filter, scale, translate })
  }
}

/** Runs after every change, before the browser paints it. */
function play({ el }: VNode): void {
  if (still()) return
  let wait = 0
  let previous = ''
  for (const child of (el as HTMLElement).children as HTMLCollectionOf<HTMLElement>) {
    if (leaving.has(child)) continue
    const old = looks.get(child) ?? returning.get(child)
    const x = old ? old.x - child.offsetLeft : 0
    const y = old ? old.y - child.offsetTop : 0
    // Neighbours that move by the same amount stay together as one block.
    const step = old ? `${x} ${y}` : 'new'
    if (step === '0 0' && looks.has(child)) continue
    if (previous && (step !== previous || !old)) wait = Math.min(wait + props.stagger, MAX_STAGGER)
    previous = step
    const options: KeyframeAnimationOptions = { delay: wait * 1000, fill: 'backwards' }
    if (!looks.has(child)) arrive(child, options, old)
    // 'add' puts this on top of a movement that is still going on, so an item
    // that has to turn around halfway does so smoothly.
    if (x || y) animate(child, [{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }], { ...options, composite: 'add' })
  }
}

function arrive(element: Element, options: KeyframeAnimationOptions, old?: Look): void {
  const away = props.from === 'bottom' || props.from === 'right' ? props.distance : -props.distance
  const sideways = props.from === 'left' || props.from === 'right'
  const translate = props.from === 'none' ? 'none' : sideways ? `${away}px 0px` : `0px ${away}px`
  // Only when it is used: an item can have a filter of its own.
  const blurred = props.blur > 0
  // No end values: every item goes to its own opacity and size.
  animate(element, [old
    ? { offset: 0, opacity: old.opacity, scale: old.scale, translate: old.translate, ...blurred && { filter: old.filter } }
    : { offset: 0, opacity: 0, scale: props.scale, translate, ...blurred && { filter: `blur(${props.blur}px)` } }], options)
}

/** Takes the item out of the layout but keeps it in place on screen until it has faded. */
function leave(element: Element, done: () => void): void {
  const look = looks.get(element)
  if (still() || !look) return done()
  const item = element as HTMLElement
  leaving.add(item)
  item.inert = true
  Object.assign(item.style, {
    position: 'absolute',
    zIndex: '-1',
    gridArea: 'auto',
    margin: '0',
    left: `${look.x}px`,
    top: `${look.y}px`,
    width: look.width,
    height: look.height,
  })
  animate(item, [{ offset: 1, opacity: 0, scale: props.scale, ...props.blur > 0 && { filter: `blur(${props.blur}px)` } }], { duration: props.duration * LEAVE_SPEED * 1000, fill: 'forwards' }, done)
}

// When an item comes back while it is still leaving, Vue removes the old element
// and directly after that adds a new one. The new one goes on from there.
function onAfterLeave(element: Element): void {
  replaced = looks.get(element)
}

function onBeforeEnter(element: Element): void {
  if (replaced) returning.set(element, replaced)
  replaced = undefined
}

watch(reduced, () => {
  if (reduced.value) for (const animation of running) animation.finish()
})
onBeforeUnmount(() => {
  for (const animation of running) animation.cancel()
})
</script>

<template>
  <!-- The vnode hooks also run when only the slot changes; onBeforeUpdate doesn't. -->
  <Group
    class="remco-animated-lists"
    :tag="tag"
    :css="false"
    move-class="remco-animated-lists-off"
    @vue:before-update="measure"
    @vue:updated="play"
    @before-enter="onBeforeEnter"
    @leave="leave"
    @after-leave="onAfterLeave"
  >
    <slot />
  </Group>
</template>

<style scoped>
/* Items that leave go below the others, but not below the list's background. */
.remco-animated-lists {
  position: relative;
  isolation: isolate;
  overflow-anchor: none;
}

/* Vue has its own way of moving items. This keeps it off, also when your items
   have a CSS transition themselves. */
.remco-animated-lists > :deep(.remco-animated-lists-off) {
  transition: none !important;
}
</style>
