<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { gsap } from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'

const props = withDefaults(defineProps<{
  tag?: 'h1' | 'h2' | 'h3' | 'p' | 'span'
  /** Seconds one letter takes. */
  duration?: number
  /** Seconds between two letters of a line. */
  stagger?: number
  /** Which letter of a line comes first. 'random' is the same on every visit. */
  order?: 'first' | 'last' | 'center' | 'random'
  /** Pixels of blur a letter starts with. */
  blur?: number
  /** Plays when the top edge is this far down the screen, in % of its height. */
  start?: number
  /** Keeps the text hidden while true, for example during an intro. */
  wait?: boolean
}>(), {
  tag: 'h2',
  duration: 0.9,
  stagger: 0.03,
  order: 'first',
  blur: 6,
  start: 70,
  wait: false,
})

// Every blurred piece costs GPU time. Longer texts move per word, and really
// long ones fade in as a whole.
const MAX_LETTERS = 100
const MAX_WORDS = 50

const root = ref<HTMLElement>()
const text = ref<HTMLElement>()
const copy = ref<HTMLElement>()
const hidden = ref(false)
const { reduced } = useReducedMotion()

let stopWaiting: (() => void) | undefined
let split: SplitText | undefined
let tween: gsap.core.Tween | undefined
let resizeObserver: ResizeObserver | undefined

/** Where each piece (a letter or a word) is in the real text. */
function findPieces(pieces: HTMLElement[]): (DOMRect | undefined)[] {
  const walker = document.createTreeWalker(text.value!, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let node = walker.nextNode() as Text | null
  let from = 0
  return pieces.map((piece) => {
    const content = piece.textContent ?? ''
    while (node) {
      const index = node.data.indexOf(content, from)
      if (index >= 0) {
        from = index + content.length
        range.setStart(node, index)
        range.setEnd(node, from)
        return range.getBoundingClientRect()
      }
      node = walker.nextNode() as Text | null
      from = 0
    }
  })
}

/**
 * Loose letters lose their kerning and may wrap differently. Moving each one
 * to its place in the real text makes the swap at the end invisible.
 */
function align(pieces: HTMLElement[]): (DOMRect | undefined)[] {
  const targets = findPieces(pieces)
  const range = document.createRange()
  const current = pieces.map((piece) => {
    range.selectNodeContents(piece)
    return range.getBoundingClientRect()
  })
  pieces.forEach((piece, i) => {
    const target = targets[i]
    const box = current[i]
    if (!target || !box) return
    piece.style.left = `${(parseFloat(piece.style.left) || 0) + target.left - box.left}px`
    piece.style.top = `${(parseFloat(piece.style.top) || 0) + target.top - box.top}px`
  })
  return targets
}

/** Lines start together. Within a line the order decides how long each piece waits, counted in letters. */
function getDelays(pieces: HTMLElement[], boxes: (DOMRect | undefined)[]): number[] {
  const lines: { from: number, size: number }[][] = []
  let lineMiddle = -Infinity
  pieces.forEach((piece, i) => {
    const box = boxes[i]
    if (lines.length === 0 || (box && box.top > lineMiddle)) {
      lines.push([])
      if (box) lineMiddle = box.top + box.height / 2
    }
    const line = lines.at(-1)!
    const last = line.at(-1)
    line.push({ from: last ? last.from + last.size : 0, size: piece.textContent?.length ?? 0 })
  })
  let count = 0
  return lines.flatMap((line) => {
    const total = line.at(-1)!.from + line.at(-1)!.size
    return line.map(({ from, size }) => {
      count++
      const turn = {
        first: from,
        last: total - from - size,
        center: Math.abs(from + size / 2 - total / 2) * 2,
        // Looks random, but is the same on every visit.
        random: Math.abs(Math.sin(count * 12.9898) * 43758.5453 % 1) * total,
      }[props.order]
      return turn * props.stagger
    })
  })
}

function play(): void {
  if (tween || !hidden.value || !root.value || !text.value || !copy.value) return

  const content = (text.value.textContent ?? '').trim()
  if (!content) return showText()
  if (content.split(/\s+/).length > MAX_WORDS) {
    tween = gsap.fromTo(text.value, { opacity: 0 }, { opacity: 1, duration: props.duration, onComplete: showText })
    return
  }

  copy.value.append(...[...text.value.childNodes].map(node => node.cloneNode(true)))
  copy.value.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'))

  const perLetter = content.replace(/\s/g, '').length <= MAX_LETTERS
  split = new SplitText(copy.value, {
    type: perLetter ? 'words,chars' : 'words',
    wordsClass: 'word',
    charsClass: 'letter',
    aria: 'none',
  })
  const pieces = (perLetter ? split.chars : split.words) as HTMLElement[]
  const delays = getDelays(pieces, align(pieces))
  tween = gsap.fromTo(pieces,
    { opacity: 0, ...(props.blur > 0 && { filter: `blur(${props.blur}px)` }) },
    {
      opacity: 1,
      ...(props.blur > 0 && {
        filter: 'blur(0px)',
        // The last bit of blur is invisible but costs as much as the rest.
        modifiers: { filter: (value: string) => parseFloat(value.slice(5)) < 0.5 ? 'none' : value },
      }),
      duration: props.duration,
      ease: 'power3.out',
      stagger: i => delays[i] ?? 0,
      onComplete: showText,
    })

  resizeObserver = new ResizeObserver(() => align(pieces))
  resizeObserver.observe(root.value)
}

/** Stop everything and remove the copy. */
function reset(): void {
  stopWaiting?.()
  tween?.kill()
  resizeObserver?.disconnect()
  split?.revert()
  copy.value?.replaceChildren()
  text.value?.style.removeProperty('opacity')
  stopWaiting = tween = resizeObserver = split = undefined
}

function showText(): void {
  reset()
  hidden.value = false
}

function prepare(): void {
  if (reduced.value) return showText()
  reset()
  hidden.value = true
  if (props.wait || !root.value) return
  stopWaiting = whenReached(root.value, props.start, play)
}

onMounted(() => {
  gsap.registerPlugin(SplitText)
  prepare()
  watch([() => ({ ...props }), reduced], prepare, { flush: 'post' })
})
onBeforeUnmount(reset)
</script>

<template>
  <!-- Tabbing to a link inside text that is still hidden shows it at once. -->
  <component :is="tag" ref="root" class="remco-letter-reveal" @focusin="showText">
    <span ref="text" class="text" :class="{ 'is-hidden': hidden }"><slot /></span>
    <!-- Filled with loose letters during the reveal, on top of the real text. -->
    <span ref="copy" class="copy" aria-hidden="true" inert />
  </component>
</template>

<style scoped>
.remco-letter-reveal {
  position: relative;
}

/* Not visibility: the text must stay readable for screen readers. */
.is-hidden {
  opacity: 0;
}

.copy {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* Keeps links underlined; inline blocks don't get this from their parent. */
.copy :deep(:is(.word, .letter)) {
  text-decoration: inherit;
}

@media print {
  .text {
    opacity: 1 !important;
  }

  .copy {
    display: none;
  }
}
</style>
