<script setup lang="ts">
import { onBeforeUnmount, onBeforeUpdate, onMounted, onUpdated, ref, watch } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { useReducedMotion } from '../_shared/useReducedMotion'

gsap.registerPlugin(ScrollTrigger, SplitText)

const props = withDefaults(defineProps<{
  tag?: 'h1' | 'h2' | 'h3' | 'p' | 'span'
  opacityFrom?: number
  /** Pixels of blur before a word lights up. */
  blur?: number
  /** Starts when the top of the text is this far down the screen, in % of its height. */
  start?: number
  /** Ends when the bottom of the text is this far down the screen, in % of its height. */
  end?: number
  scrub?: number
  softness?: number
}>(), {
  tag: 'p',
  opacityFrom: 0.2,
  blur: 0,
  start: 70,
  end: 70,
  scrub: 0,
  softness: 1,
})

const root = ref<HTMLElement>()
const { reduced } = useReducedMotion()

let timeline: gsap.core.Timeline | undefined
let resizeObserver: ResizeObserver | undefined
let restoreText: (() => void) | undefined

/** Wraps every word in a span. Returns the words and a function that undoes it. */
function splitWords(element: HTMLElement) {
  // Vue keeps updating the text nodes it made, so undoing has to bring back
  // those same nodes. SplitText's own revert() only creates copies.
  const parents = [element, ...element.querySelectorAll('*')]
    .map(parent => ({ parent, children: [...parent.childNodes] }))
    .filter(({ children }) => children.some(child => child instanceof Text))
  const texts = parents.flatMap(({ children }) => children)
    .filter(child => child instanceof Text)
    .map(node => ({ node, value: node.data }))

  // Vue also places empty text nodes, which SplitText would turn into spaces.
  for (const { node, value } of texts) if (value === '') node.remove()

  const split = new SplitText(element, {
    type: 'words',
    tag: 'span',
    wordsClass: 'remco-word-fade__word',
    aria: 'none', // whole words in plain spans are still read as normal text
    reduceWhiteSpace: false, // keeps non-breaking spaces
  })

  const restore = () => {
    split.revert()
    for (const { node, value } of texts) node.data = value
    for (const { parent, children } of parents) parent.replaceChildren(...children)
  }
  return { words: split.words, restore }
}

/** Near the bottom of a page the scroll can end too soon. Then finish exactly there. */
function keepReachable(trigger: ScrollTrigger): void {
  const lastScroll = ScrollTrigger.maxScroll(window)
  if (!root.value || trigger.end <= lastScroll) return
  const start = Math.min(trigger.start, lastScroll - root.value.offsetHeight)
  // GSAP's types miss this method, and it reads an end of exactly 0 as "not set".
  const { setPositions } = trigger as unknown as { setPositions: (start: number, end: number) => void }
  setPositions(start, lastScroll || -0.001)
}

function stop(): void {
  resizeObserver?.disconnect()
  timeline?.scrollTrigger?.kill()
  timeline?.kill()
  resizeObserver = timeline = undefined
}

function reset(): void {
  stop()
  restoreText?.()
  restoreText = undefined
}

function build(): void {
  reset()
  if (!root.value || reduced.value) return

  const { words, restore } = splitWords(root.value)
  restoreText = restore
  if (words.length === 0) return

  timeline = gsap.timeline({
    scrollTrigger: {
      trigger: root.value,
      start: `top ${props.start}%`,
      end: `bottom ${props.end}%`,
      scrub: props.scrub > 0 ? props.scrub : true,
      onRefresh: keepReachable,
    },
  })
  // Words start one unit apart. A longer duration makes neighbours overlap.
  timeline.fromTo(words, { opacity: props.opacityFrom, ...(props.blur > 0 && { '--blur': `${props.blur * 2}px` }) }, {
    opacity: 1,
    ...(props.blur > 0 && { '--blur': '0px' }),
    duration: Math.max(1, props.softness),
    stagger: 1,
    ease: 'none',
  })

  // Content that loads later can move the text, so measure again.
  resizeObserver = new ResizeObserver(() => timeline?.scrollTrigger?.refresh())
  resizeObserver.observe(document.body)
}

onMounted(build)
// Also runs when a setting or the slot changes: Vue updates the original text,
// then it is split again.
onBeforeUpdate(reset)
onUpdated(build)
watch(reduced, build)
// The words stay as they are, so the text doesn't jump during a page transition.
onBeforeUnmount(stop)
</script>

<template>
  <component :is="tag" ref="root" class="remco-word-fade" :class="{ 'is-blurred': blur > 0 && !reduced }">
    <slot />
  </component>
</template>

<style scoped>
/* Only the shadow of the letters shows. It looks the same as filter: blur(), but a filter
   on every word is four times as heavy. */
.is-blurred :deep(.remco-word-fade__word) {
  text-shadow: 0 0 var(--blur, 0) currentcolor;
  -webkit-text-fill-color: transparent;
}

@media print {
  .remco-word-fade :deep(.remco-word-fade__word) {
    opacity: 1 !important;
    text-shadow: none !important;
    -webkit-text-fill-color: currentcolor !important;
  }
}
</style>
