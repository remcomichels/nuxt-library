<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useSlots } from 'vue'

const props = withDefaults(defineProps<{
  /** How the cover leaves. */
  variant?: 'slide' | 'curve' | 'columns' | 'curtain' | 'zoom' | 'iris' | 'blocks'
  /** Seconds before the cover leaves. The number and the words use this time. */
  delay?: number
  /** Seconds it takes to leave. */
  duration?: number
  /** The side it leaves through, for slide, curve and columns. */
  direction?: 'up' | 'down' | 'left' | 'right'
  /** Number of strips of `columns`, and of blocks next to each other of `blocks`. */
  columns?: number
  /** A big number that runs from 0 to 100 first. */
  count?: boolean
  /** Words that flash by before the logo, with commas in between. */
  words?: string
  /** Any CSS easing. The default is the same curve as GSAP's power3.inOut. */
  ease?: string
  /** Play on every page load, or only on the first one of a browser session. */
  once?: 'load' | 'session'
  /** Cover the nearest positioned parent instead of the whole screen. */
  contained?: boolean
}>(), {
  variant: 'slide',
  delay: 0.3,
  duration: 1,
  direction: 'up',
  columns: 5,
  count: false,
  words: '',
  ease: 'cubic-bezier(0.76, 0, 0.24, 1)',
  once: 'load',
  contained: false,
})

/** The cover is gone, also when it was skipped or never shown. */
const emit = defineEmits<{ done: [] }>()

const AWAY = {
  up: 'translateY(-100%)',
  down: 'translateY(100%)',
  left: 'translateX(-100%)',
  right: 'translateX(100%)',
}

const STORAGE_KEY = 'remco-intro'

// Part of the server HTML, so a returning visitor never sees the cover flash
// while the website's own JavaScript is still loading.
const HIDE_IF_SEEN = `try{if(sessionStorage.getItem('${STORAGE_KEY}'))document.currentScript.parentElement.dataset.seen=''}catch{}`

const slots = useSlots()
const wordList = computed(() => props.words.split(',').map(word => word.trim()).filter(Boolean))
/** Seconds that each word is shown. The logo comes last, or the last word stays when there is no logo. */
const wordTime = computed(() => props.delay / Math.max(1, wordList.value.length + (slots.default ? 1 : 0)))

/** Looks random from 0 to 1, but is always the same for a number: on the server and in every browser. */
function chance(index: number): number {
  let mixed = Math.imul(index + 1, 0x9E3779B1)
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x85EBCA6B)
  return ((mixed ^ (mixed >>> 13)) >>> 0) / 2 ** 32
}

/** The pieces the cover breaks into: how each one is cut out, where it goes and when. */
const strips = computed(() => {
  if (props.variant === 'curtain') {
    return [
      { clipPath: 'inset(0 50% 0 0)', '--away': 'translateX(-50%)' },
      { clipPath: 'inset(0 0 0 calc(50% - 1.5px))', '--away': 'translateX(50%)' },
    ].map(strip => ({ ...strip, animationDelay: `${props.delay}s`, animationDuration: `${props.duration}s` }))
  }
  const count = Math.max(1, Math.round(props.columns))
  if (props.variant === 'blocks') {
    const rows = Math.ceil(count * 0.6)
    const total = count * rows
    return Array.from({ length: total }, (_, index) => {
      const [column, row] = [index % count, Math.floor(index / count)]
      const left = `calc(${column / count * 100}% - ${column ? 1.5 : 0}px)`
      const top = `calc(${row / rows * 100}% - ${row ? 1.5 : 0}px)`
      return {
        clipPath: `inset(${top} ${(1 - (column + 1) / count) * 100}% ${(1 - (row + 1) / rows) * 100}% ${left})`,
        animationDelay: `${props.delay}s`,
        animationDuration: `${props.duration * (0.05 + 0.95 * chance(index))}s`,
      }
    })
  }
  if (props.variant !== 'columns') return []
  const sideways = props.direction === 'left' || props.direction === 'right'
  return Array.from({ length: count }, (_, index) => {
    // A little overlap, so no line of the page shines through.
    const from = `calc(${index / count * 100}% - ${index ? 1.5 : 0}px)`
    const to = `${(1 - (index + 1) / count) * 100}%`
    return {
      clipPath: sideways ? `inset(${from} 0 ${to} 0)` : `inset(0 ${to} 0 ${from})`,
      '--away': AWAY[props.direction],
      // Every strip takes 60% of the time, the starts are spread over the rest.
      animationDelay: `${props.delay + (count > 1 ? index / (count - 1) : 0) * props.duration * 0.4}s`,
      animationDuration: `${props.duration * 0.6}s`,
    }
  })
})

// zoom shows the page through the logo. No CSS cuts text out of a box, but two
// layers together do: the first makes everything black except the logo, the
// second adds the colour of the cover everywhere except in the logo.
const layerCount = computed(() => props.variant === 'zoom' ? 2 : 1)

const layers = ref<HTMLElement[]>([])
const visible = ref(true)
const run = ref(0)

function finish(): void {
  if (!visible.value) return
  visible.value = false
  emit('done')
}

// Ignores animations of the slot content, and of a panel that replay() replaced.
function onAnimationOver(event: AnimationEvent): void {
  if (event.target === layers.value[0]) finish()
}

// The CSS animation starts at first paint, so it can be over before Vue
// listens. With reduced motion there is no animation at all.
function finishIfOver(): void {
  const animations = layers.value[0]?.getAnimations() ?? []
  if (animations.every(animation => animation.playState === 'finished')) finish()
}

/** True from the second page load of this browser session. */
function seenBefore(): boolean {
  try {
    const seen = sessionStorage.getItem(STORAGE_KEY) !== null
    sessionStorage.setItem(STORAGE_KEY, '1')
    return seen
  } catch {
    return false // Storage is blocked: just play it.
  }
}

/** Play it again, also when `once` is 'session'. */
async function replay(): Promise<void> {
  run.value++
  visible.value = true
  await nextTick()
  finishIfOver()
}

onMounted(() => {
  if (props.once === 'session' && seenBefore()) finish()
  else finishIfOver()
})

defineExpose({ replay, skip: finish })
</script>

<template>
  <div
    v-if="visible"
    :key="run"
    class="remco-intro"
    :class="[`is-${variant}`, `to-${direction}`, { 'is-contained': contained }]"
    :style="{ '--delay': `${delay}s`, '--duration': `${duration}s`, '--ease': ease, '--word': `${wordTime}s`, '--away': AWAY[direction] }"
  >
    <component :is="'script'" v-if="once === 'session' && run === 0" :innerHTML="HIDE_IF_SEEN" />
    <div
      v-for="layer in layerCount"
      :key="layer"
      ref="layers"
      class="remco-intro__panel"
      :aria-hidden="layer > 1 || undefined"
      @animationend="onAnimationOver"
      @animationcancel="onAnimationOver"
    >
      <div v-for="(strip, index) in strips" :key="index" class="remco-intro__strip" :style="strip" />
      <div v-if="variant === 'curve'" class="remco-intro__bend" />
      <div class="remco-intro__ink">
        <div class="remco-intro__content">
          <span
            v-for="(word, index) in wordList"
            :key="index"
            class="remco-intro__word"
            :class="{ 'is-last': !$slots.default && index === wordList.length - 1 }"
            :style="{ animationDelay: `${index * wordTime}s` }"
            aria-hidden="true"
          >{{ word }}</span>
          <div
            v-if="$slots.default"
            class="remco-intro__logo"
            :class="{ 'remco-intro__word is-last': wordList.length }"
            :style="{ animationDelay: `${wordList.length * wordTime}s` }"
          >
            <slot />
          </div>
        </div>
        <span v-if="count" class="remco-intro__count" aria-hidden="true" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* How far the iris is open, from the middle (0%) to the corners (100%). */
@property --remco-intro-hole {
  syntax: '<percentage>';
  inherits: false;
  initial-value: 0%;
}

/* A whole number that CSS can animate, so counting works without JavaScript. */
@property --remco-intro-number {
  syntax: '<integer>';
  inherits: true;
  initial-value: 0;
}

/* Clips the panel while it leaves. Never catches clicks itself: without
   JavaScript this element stays in the page. */
.remco-intro {
  position: fixed;
  inset: 0;
  z-index: var(--remco-intro-z-index, 9999);
  overflow: hidden;
  pointer-events: none;
}

.remco-intro.is-contained {
  position: absolute;
  border-radius: inherit;
}

.remco-intro__panel {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  pointer-events: auto;
  color: var(--remco-intro-color, light-dark(#0e0e0e, #f1f2ee));
  background: var(--remco-intro-background, light-dark(#f1f2ee, #0e0e0e));
  /* Plain CSS, so the cover also leaves when JavaScript fails to load. */
  animation: remco-intro-leave var(--duration) var(--ease) var(--delay) both;
}

.remco-intro__ink,
.remco-intro__content {
  position: absolute;
  inset: 0;
}

.remco-intro__ink {
  overflow: hidden;
  container-type: size;
}

.remco-intro__content {
  display: grid;
  place-items: center;
}

/* Words and logo take turns in the same place. */
.remco-intro__word,
.remco-intro__logo {
  grid-area: 1 / 1;
}

.remco-intro__word {
  font-size: var(--remco-intro-word-size, clamp(32px, 9cqw, 120px));
  font-weight: 500;
  line-height: 1.1;
  letter-spacing: -0.04em;
  opacity: 0;
  animation: remco-intro-word var(--word) cubic-bezier(0.2, 0.8, 0.2, 1);
}

.remco-intro__logo.remco-intro__word {
  font: inherit;
  letter-spacing: inherit;
}

.remco-intro__word.is-last {
  animation-fill-mode: forwards;
}

.remco-intro__count {
  position: absolute;
  right: 0.14em;
  bottom: 0.1em;
  font-size: var(--remco-intro-count-size, clamp(72px, 24cqw, 340px));
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 0.8;
  letter-spacing: -0.06em;
  counter-reset: remco-intro var(--remco-intro-number, 0);
  /* 100 stays for a moment before the cover leaves. */
  animation: remco-intro-count calc(var(--delay) * 0.88) cubic-bezier(0.5, 0, 0.2, 1) both;
}

.remco-intro__count::before {
  content: counter(remco-intro);
}

/* columns, blocks and curtain: the strips are the cover, the logo fades first. */
.is-columns .remco-intro__panel,
.is-blocks .remco-intro__panel,
.is-curtain .remco-intro__panel {
  background: none;
  animation-name: remco-intro-hide;
}

.remco-intro__strip {
  position: absolute;
  inset: 0;
  background: var(--remco-intro-background, light-dark(#f1f2ee, #0e0e0e));
  animation: remco-intro-leave var(--ease) both;
}

.is-columns .remco-intro__ink,
.is-blocks .remco-intro__ink,
.is-curtain .remco-intro__ink {
  animation: remco-intro-fade calc(var(--duration) * 0.3) var(--delay) both;
}

/* A block is there or it is not. */
.is-blocks .remco-intro__strip {
  animation-name: remco-intro-hide;
  animation-timing-function: linear;
}

/* iris: a round hole that grows until it has reached the corners. */
.is-iris .remco-intro__panel {
  --hole: var(--remco-intro-hole, 0%);
  mask-image: radial-gradient(circle farthest-corner at var(--remco-intro-iris-origin, 50% 50%), transparent calc(var(--hole) - 0.15%), #000 var(--hole));
  animation-name: remco-intro-iris;
}

/* curve: a half ellipse on the edge that leaves last, deepest at full speed. */
.remco-intro__bend {
  position: absolute;
  background: var(--remco-intro-background, light-dark(#f1f2ee, #0e0e0e));
  animation: var(--duration) var(--delay) both;
}

.to-up .remco-intro__bend,
.to-down .remco-intro__bend {
  right: -10%;
  left: -10%;
  height: 28%;
  animation-name: remco-intro-bend-y;
}

.to-up .remco-intro__bend {
  top: calc(100% - 1px);
  border-radius: 0 0 50% 50% / 0 0 100% 100%;
  transform-origin: top;
}

.to-down .remco-intro__bend {
  bottom: calc(100% - 1px);
  border-radius: 50% 50% 0 0 / 100% 100% 0 0;
  transform-origin: bottom;
}

.to-left .remco-intro__bend,
.to-right .remco-intro__bend {
  top: -10%;
  bottom: -10%;
  width: 20%;
  animation-name: remco-intro-bend-x;
}

.to-left .remco-intro__bend {
  left: calc(100% - 1px);
  border-radius: 0 100% 100% 0 / 0 50% 50% 0;
  transform-origin: left;
}

.to-right .remco-intro__bend {
  right: calc(100% - 1px);
  border-radius: 100% 0 0 100% / 50% 0 0 50%;
  transform-origin: right;
}

/* zoom: the two layers must blend with the page itself, so nothing around them
   may form a group of its own. That is why this box is not there. */
.remco-intro.is-zoom {
  display: contents;
}

.is-zoom .remco-intro__panel {
  position: fixed;
  inset: 0;
  z-index: var(--remco-intro-z-index, 9999);
  width: auto;
  height: auto;
  overflow: hidden;
  animation-name: remco-intro-zoom-out;
  animation-timing-function: linear;
}

.is-zoom.is-contained .remco-intro__panel {
  position: absolute;
  border-radius: inherit;
}

.is-zoom .remco-intro__panel:nth-last-child(2) {
  background: #000;
  mix-blend-mode: multiply;
}

.is-zoom .remco-intro__panel:last-child {
  mix-blend-mode: plus-lighter;
}

.is-zoom .remco-intro__panel:nth-last-child(2) .remco-intro__ink {
  filter: brightness(0) invert(1);
}

.is-zoom .remco-intro__panel:last-child .remco-intro__ink {
  filter: brightness(0);
}

.is-zoom .remco-intro__content {
  transform-origin: var(--remco-intro-zoom-origin, 50% 50%);
  animation: remco-intro-zoom var(--duration) var(--ease) var(--delay) both;
}

.remco-intro[data-seen] {
  display: none;
}

@keyframes remco-intro-leave {
  from {
    visibility: visible;
    transform: none;
  }

  to {
    visibility: hidden;
    transform: var(--away);
  }
}

@keyframes remco-intro-hide {
  from {
    visibility: visible;
  }

  to {
    visibility: hidden;
  }
}

@keyframes remco-intro-iris {
  from {
    visibility: visible;
    --remco-intro-hole: 0%;
  }

  to {
    visibility: hidden;
    --remco-intro-hole: 101%;
  }
}

@keyframes remco-intro-fade {
  to {
    opacity: 0;
  }
}

@keyframes remco-intro-word {
  from {
    opacity: 1;
    transform: translateY(0.12em);
  }

  50%,
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes remco-intro-count {
  to {
    --remco-intro-number: 100;
  }
}

@keyframes remco-intro-bend-y {
  from,
  to {
    transform: scaleY(0);
  }

  from {
    animation-timing-function: cubic-bezier(0.5, 0, 0.5, 1);
  }

  50% {
    transform: scaleY(1);
    animation-timing-function: cubic-bezier(0.5, 0, 0.5, 1);
  }
}

@keyframes remco-intro-bend-x {
  from,
  to {
    transform: scaleX(0);
  }

  from {
    animation-timing-function: cubic-bezier(0.5, 0, 0.5, 1);
  }

  50% {
    transform: scaleX(1);
    animation-timing-function: cubic-bezier(0.5, 0, 0.5, 1);
  }
}

@keyframes remco-intro-zoom {
  to {
    transform: scale(50);
  }
}

/* The fade is for logos that never cover a corner of the screen. */
@keyframes remco-intro-zoom-out {
  from,
  70% {
    visibility: visible;
    opacity: 1;
  }

  to {
    visibility: hidden;
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .remco-intro,
  .remco-intro.is-zoom {
    display: none;
  }
}
</style>
