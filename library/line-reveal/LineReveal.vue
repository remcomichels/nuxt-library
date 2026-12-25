<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** The HTML element to render. */
  tag?: 'h1' | 'h2' | 'h3' | 'p' | 'span'
  /** Seconds one line takes to slide up. */
  duration?: number
  /** Seconds between one line and the next. */
  stagger?: number
  /** Any GSAP ease. */
  ease?: string
  /** When the reveal starts, as a ScrollTrigger position. */
  start?: string
}>(), {
  tag: 'p',
  duration: 0.9,
  stagger: 0.09,
  ease: 'power3.out',
  start: 'top 85%',
})

// However many lines there are, the last one starts within this many seconds.
const MAX_TOTAL_STAGGER = 2

const { reduced } = useReducedMotion()
const root = ref<HTMLElement>()
const text = ref<HTMLElement>()
const copy = ref<HTMLElement>()

// 'shown' on the server, so the text is visible without JavaScript.
const phase = ref<'shown' | 'waiting' | 'playing'>('shown')

let trigger: ScrollTrigger | undefined
let observer: ResizeObserver | undefined
let tween: gsap.core.Tween | undefined

function stop(): void {
  trigger?.kill()
  observer?.disconnect()
  tween?.kill()
  trigger = observer = tween = undefined
  copy.value?.replaceChildren()
}

function finish(): void {
  stop()
  phase.value = 'shown'
}

function wait(): void {
  finish()
  if (reduced.value || !root.value) return
  phase.value = 'waiting'
  trigger = ScrollTrigger.create({
    trigger: root.value,
    // clamp() keeps the start reachable for text at the very end of a page.
    start: `clamp(${props.start || 'top 85%'})`,
    once: true,
    onEnter: play,
  })
}

// Vue keeps control of the real text. A copy is cut into lines and animated on
// top of it, and thrown away afterwards, so the finished text wraps normally.
function play(): void {
  if (!text.value) return
  phase.value = 'playing'
  // Calls build() right away, and again when the text gets another size.
  observer = new ResizeObserver(build)
  observer.observe(text.value)
}

function build(): void {
  if (!text.value || !copy.value) return
  const time = tween?.time() ?? 0
  tween?.kill()

  const lines = splitLines(text.value).map((content) => {
    const line = document.createElement('span')
    line.className = 'remco-line-reveal__line'
    line.append(content)
    return line
  })
  if (lines.length === 0) return finish()

  copy.value.replaceChildren(...lines.map((line) => {
    const mask = document.createElement('span')
    mask.className = 'remco-line-reveal__mask'
    mask.append(line)
    return mask
  }))
  for (const element of copy.value.querySelectorAll('[id]')) element.removeAttribute('id')

  tween = gsap.from(lines, {
    yPercent: 100,
    duration: props.duration,
    ease: props.ease,
    stagger: Math.min(props.stagger, MAX_TOTAL_STAGGER / lines.length),
    onComplete: finish,
  })
  tween.time(time)
}

// Asks the browser where every letter is, so the lines are the same as on the
// page, also with `text-wrap: balance`, hyphens or links inside the text.
function splitLines(element: HTMLElement): Node[] {
  const starts: [node: Node, offset: number][] = []
  const letter = document.createRange()
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let bottom = -Infinity

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const { length } = node as Text
    for (let i = 0; i < length; i++) {
      letter.setStart(node, i)
      letter.setEnd(node, i + 1)
      const box = letter.getBoundingClientRect()
      if (box.width === 0) continue
      if (box.top + box.height / 2 > bottom) {
        starts.push([node, i])
        bottom = box.bottom
      } else {
        bottom = Math.max(bottom, box.bottom)
      }
    }
  }

  return starts.map((start, i) => {
    const line = document.createRange()
    line.setStart(...start)
    line.setEnd(...(starts[i + 1] ?? [element, element.childNodes.length] as const))

    // A line that is completely inside a link or <em> still needs that element.
    let content: Node = line.cloneContents()
    let parent = line.commonAncestorContainer
    for (; parent !== element; parent = parent.parentNode!) {
      if (parent.nodeType !== Node.ELEMENT_NODE) continue
      const wrapper = parent.cloneNode(false)
      wrapper.appendChild(content)
      content = wrapper
    }
    return content
  })
}

onMounted(() => {
  gsap.registerPlugin(ScrollTrigger)
  wait()
})
onBeforeUnmount(stop)

watch(reduced, (isReduced) => { if (isReduced) finish() })
// After the render, because a new tag means a new element.
watch(() => [props.tag, props.duration, props.stagger, props.ease, props.start], wait, { flush: 'post' })
</script>

<template>
  <!-- Tabbing to a link inside text that is still hidden shows it at once. -->
  <component :is="tag" ref="root" class="remco-line-reveal" @focusin="finish">
    <span class="remco-line-reveal__inner">
      <span ref="text" class="remco-line-reveal__text" :class="{ 'is-hidden': phase !== 'shown' }"><slot /></span>
      <span ref="copy" class="remco-line-reveal__copy" aria-hidden="true" inert />
    </span>
  </component>
</template>

<style scoped>
.remco-line-reveal,
.remco-line-reveal__inner,
.remco-line-reveal__text {
  display: block;
}

.remco-line-reveal__inner {
  position: relative;
}

/* Opacity, not visibility: screen readers can still read the text. */
.remco-line-reveal__text.is-hidden {
  opacity: 0;
}

.remco-line-reveal__copy {
  position: absolute;
  inset: 0;
  /* A column stops the negative margins of the masks from collapsing. */
  display: flex;
  flex-direction: column;
  white-space: nowrap;
  pointer-events: none;
}

/* The mask is a bit larger than the line, so g, p, y and slanted letters are
   not cut off. The negative margin keeps every line in its place. */
.remco-line-reveal__copy :deep(.remco-line-reveal__mask) {
  flex-shrink: 0;
  margin: -0.25em -0.1em;
  padding: 0 0.1em;
  overflow: clip;
}

.remco-line-reveal__copy :deep(.remco-line-reveal__line) {
  display: block;
  padding: 0.25em 0;
}

.remco-line-reveal__copy :deep(.remco-line-reveal__mask:not(:first-child)) {
  text-indent: 0;
}

@media print {
  .remco-line-reveal__text.is-hidden {
    opacity: 1;
  }
}
</style>
