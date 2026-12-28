<script setup lang="ts">
import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'

const props = withDefaults(defineProps<{
  tag?: 'h1' | 'h2' | 'h3' | 'p' | 'span'
  duration?: number
  stagger?: number
  offset?: number
  rotate?: number
  /** Plays when the top edge is this far down the screen, in % of its height. */
  start?: number
}>(), {
  tag: 'p',
  duration: 0.9,
  stagger: 0.3,
  offset: 20,
  rotate: 5,
  start: 70,
})

// The last word of a long text starts at most this many seconds after the first.
const MAX_SPREAD = 4

const { reduced } = useReducedMotion()
const root = ref<HTMLElement>()
const text = ref<HTMLElement>()
const split = ref(false)

let fontsReady = false
let playing = false
let copiedText = ''
let copy: HTMLElement | undefined
let context: gsap.Context | undefined
let stopWaiting: (() => void) | undefined

// Only a copy is split. The real text stays untouched, so Vue can update it,
// its links keep working and it wraps normally once the copy is gone.
function createCopy(source: HTMLElement): HTMLElement {
  const element = source.cloneNode(true) as HTMLElement
  element.className = 'remco-word-reveal__copy'
  element.setAttribute('aria-hidden', 'true')
  element.inert = true
  for (const child of element.querySelectorAll('[id]')) child.removeAttribute('id')
  // SplitText turns Vue's empty text nodes into extra spaces.
  element.normalize()
  return element
}

function wordPositions(source: HTMLElement): number[] {
  const positions: number[] = []
  const nodes = document.createTreeWalker(source, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (nodes.nextNode()) {
    for (const word of (nodes.currentNode.nodeValue ?? '').matchAll(/[^ \t\r\n]+/g)) {
      range.setStart(nodes.currentNode, word.index)
      range.setEnd(nodes.currentNode, word.index + word[0].length)
      positions.push(range.getBoundingClientRect().left)
    }
  }
  return positions
}

function setUp(): void {
  finish()
  if (!fontsReady || reduced.value || !root.value || !text.value?.textContent?.trim()) return

  const element = createCopy(text.value)
  const positions = wordPositions(text.value)
  copy = element
  copiedText = text.value.textContent
  split.value = true
  // Also swap at once, before Vue's next update: the words are measured below.
  text.value.classList.add('is-split')
  root.value.append(element)

  gsap.registerPlugin(SplitText)
  let tween: gsap.core.Tween | undefined
  context = gsap.context(() => {
    const { words } = SplitText.create(element, {
      type: 'words',
      wordsClass: 'remco-word-reveal__word',
      aria: 'none',
      // Collapse white space as the browser does, but keep non-breaking spaces.
      reduceWhiteSpace: false,
      prepareText: value => value.replace(/[ \t\r\n]+/g, ' '),
    })
    // Separate words lose the kerning around spaces. Shift them those few pixels,
    // so nothing jumps when the real text returns.
    const shifts = words.map((word, i) => {
      const shift = (positions[i] ?? 0) - word.getBoundingClientRect().left
      return positions.length === words.length && Math.abs(shift) < 20 ? shift : 0
    })
    tween = gsap.fromTo(words, { x: i => shifts[i] ?? 0, opacity: 0, y: props.offset, rotation: props.rotate }, {
      x: i => shifts[i] ?? 0,
      opacity: 1,
      y: 0,
      rotation: 0,
      duration: props.duration,
      ease: 'power3.out',
      stagger: Math.min(props.stagger, MAX_SPREAD / words.length),
      paused: true,
      immediateRender: true,
      onComplete: finish,
    })
  })
  stopWaiting = whenReached(root.value, props.start, () => {
    playing = true
    tween?.play()
  })
}

/** Show the real text and remove everything the reveal added. */
function finish(): void {
  stopWaiting?.()
  context?.revert()
  stopWaiting = context = undefined
  copy?.remove()
  copy = undefined
  playing = false
  split.value = false
  text.value?.classList.remove('is-split')
}

onMounted(async () => {
  await document.fonts.ready
  fontsReady = true
  setUp()
})

watch([() => ({ ...props }), reduced], setUp, { flush: 'post' })

// The slot changed while its copy is on screen.
onUpdated(() => {
  if (!copy || text.value?.textContent === copiedText) return
  if (playing) finish()
  else setUp()
})

onBeforeUnmount(() => {
  fontsReady = false
  finish()
})
</script>

<template>
  <!-- Focus on a link in the text must be visible, so don't wait for the reveal. -->
  <component :is="tag" ref="root" class="remco-word-reveal" @focusin="finish">
    <span ref="text" class="remco-word-reveal__text" :class="{ 'is-split': split }"><slot /></span>
  </component>
</template>

<style scoped>
.remco-word-reveal {
  position: relative;
}

/* Invisible on top of the copy: still there for screen readers, clicks and selecting. */
.remco-word-reveal__text.is-split {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  opacity: 0;
}

@media print {
  .remco-word-reveal__text.is-split {
    position: static;
    opacity: 1;
  }

  .remco-word-reveal :deep(.remco-word-reveal__copy) {
    display: none;
  }
}
</style>
