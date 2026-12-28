<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { whenReached } from '../_shared/whenReached'

const props = withDefaults(defineProps<{
  /** The number to end on. */
  value: number
  from?: number
  /** 'count' shows every step, 'roll' turns each digit like an old milometer. */
  effect?: 'count' | 'roll'
  /** Seconds. */
  duration?: number
  ease?: 'none' | 'power2.out' | 'power4.out' | 'power2.inOut'
  decimals?: number
  prefix?: string
  suffix?: string
  /** Language code for separators, such as 'en-US' or 'nl-NL'. */
  locale?: string
  /** Counts when the top edge is this far down the screen, in % of its height. */
  start?: number
}>(), {
  from: 0,
  effect: 'count',
  duration: 2,
  ease: 'power2.out',
  decimals: 0,
  prefix: '',
  suffix: '',
  locale: 'en-US',
  start: 70,
})

// The same curves as the GSAP eases with these names.
const EASES = {
  'none': (t: number) => t,
  'power2.out': (t: number) => 1 - (1 - t) ** 3,
  'power4.out': (t: number) => 1 - (1 - t) ** 5,
  'power2.inOut': (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3,
}

const root = useTemplateRef<HTMLElement>('root')
const { add } = useRaf()
const { reduced } = useReducedMotion()

// False on the server, so the HTML holds only the final number.
const counting = ref(false)
const first = ref(props.from)
const current = ref(props.value)
const eased = ref(0)
// Where the digits are, from the last one to the first, when a new value comes in halfway a roll.
let held: number[] | undefined
let progress = 0
let visible = false
let reached = false
let stopWaiting: (() => void) | undefined
let observer: IntersectionObserver | undefined
let stopLoop: (() => void) | undefined

const places = computed(() => Math.min(20, Math.max(0, Math.round(props.decimals) || 0)))

const formatter = computed(() => {
  const options = { minimumFractionDigits: places.value, maximumFractionDigits: places.value }
  try {
    return new Intl.NumberFormat(props.locale, options)
  } catch {
    return new Intl.NumberFormat('en-US', options) // unknown language code
  }
})

function formatNumber(number: number): string {
  // Rounding first and adding 0 turns "-0" into "0".
  return formatter.value.format(Number(number.toFixed(places.value)) + 0)
}
const format = (number: number): string => `${props.prefix}${formatNumber(number)}${props.suffix}`

const modulo = (number: number): number => (number % 10 + 10) % 10
const digitsOf = (text: string): number[] => [...text].filter(char => /\d/.test(char)).map(Number)

/** Every character of the final number. A digit has a place it rolls from, and how far. */
const plan = computed(() => {
  const text = formatNumber(props.value)
  if (props.effect !== 'roll' || !counting.value || digitsOf(text).length === 0) return null
  const before = held ?? digitsOf(formatNumber(first.value)).reverse()
  const way = props.value >= first.value ? 1 : -1
  let left = digitsOf(text).length
  let changing = 0
  return [...text].map((char) => {
    if (!/\d/.test(char)) return { char }
    left--
    const from = before[left] ?? 0
    const near = way * modulo(way * (Number(char) - from))
    // The first digit that changes takes the short way. The ones after it turn around more often.
    const turns = near === 0 && changing === 0 ? 0 : Math.min(changing++, 3)
    return { char, from, travel: near + way * 10 * turns }
  })
})
/** Two digits per place: the one that leaves and the one that comes in. */
const columns = computed(() => plan.value?.map(({ char, from, travel }) => {
  if (from === undefined || travel === undefined) return { char }
  const at = from + travel * eased.value
  const whole = Math.floor(at + 1e-9)
  const part = Math.max(0, at - whole)
  return { char, at: modulo(at), parts: [{ digit: modulo(whole), y: -part * 100 }, { digit: modulo(whole + 1), y: (1 - part) * 100 }] }
}) ?? null)

function pause(): void {
  stopLoop?.()
  stopLoop = undefined
}

function resume(): void {
  if (counting.value && visible && reached) stopLoop ??= add(step)
}

function finish(): void {
  pause()
  counting.value = false
  held = undefined
  current.value = props.value
}

function countFrom(number: number): void {
  if (reduced.value || number === props.value) return finish()
  // Before `counting` starts, so the places are worked out with these.
  held = columns.value?.flatMap(({ at }) => at ?? []).reverse()
  progress = 0
  eased.value = 0
  first.value = number
  current.value = number
  counting.value = true
  resume()
}

function step(_time: number, deltaTime: number): void {
  progress = props.duration > 0 ? progress + deltaTime / 1000 / props.duration : 1
  if (progress >= 1) return finish()
  const ease = EASES[props.ease] ?? EASES['power2.out']
  eased.value = ease(progress)
  current.value = first.value + (props.value - first.value) * eased.value
}

function waitForScroll(): void {
  stopWaiting?.()
  if (!root.value || reached) return
  stopWaiting = whenReached(root.value, props.start, () => {
    reached = true
    resume()
  })
}

onMounted(() => {
  countFrom(props.from)
  observer = new IntersectionObserver((entries) => {
    visible = entries.at(-1)?.isIntersecting ?? false
    if (visible) resume()
    else pause()
  })
  if (root.value) observer.observe(root.value)
  waitForScroll()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  stopWaiting?.()
  pause()
})

watch(() => props.value, () => countFrom(current.value))
// These only show during a count, so changing them plays it again.
watch(() => [props.from, props.duration, props.ease, props.effect], () => countFrom(props.from))
watch(() => props.start, waitForScroll)
watch(reduced, (isReduced) => { if (isReduced) finish() })
</script>

<template>
  <span ref="root" class="remco-count-up" :class="{ 'is-counting': counting, 'can-roll': effect === 'roll' }">
    <!-- Always the final number: for screen readers, search engines and the width. -->
    <span class="final">{{ format(value) }}</span>
    <template v-if="counting">
      <!-- Keeps the width steady when the first number is the wider one. -->
      <span class="copy first" aria-hidden="true">{{ format(first) }}</span>
      <span v-if="columns" class="copy roll" aria-hidden="true">{{ prefix }}<template v-for="(column, i) in columns" :key="i"><span v-if="column.parts" class="digit"><span class="room">{{ column.char }}</span><span v-for="(part, p) in column.parts" :key="p" class="part" :style="{ transform: `translateY(${part.y}%)` }">{{ part.digit }}</span></span><template v-else>{{ column.char }}</template></template>{{ suffix }}</span>
      <span v-else class="copy" aria-hidden="true">{{ format(current) }}</span>
    </template>
  </span>
</template>

<style scoped>
/* All numbers share one grid cell, which is as wide as the widest. */
.remco-count-up {
  display: inline-grid;
  max-width: 100%;
  font-variant-numeric: tabular-nums;
}

.final,
.copy {
  grid-area: 1 / 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

/* Not visibility: hidden, because screen readers would skip it. */
.is-counting .final,
.first {
  opacity: 0;
}

.copy {
  pointer-events: none;
  user-select: none;
}

/* Loose digits have no kerning, so the real number does without it too. */
.can-roll {
  font-kerning: none;
}

.digit {
  position: relative;
  display: inline-block;
  /* A little wider than the digit: tight letter spacing would cut it off. */
  clip-path: inset(0 -0.15em);
}

.room {
  visibility: hidden;
}

.part {
  position: absolute;
  inset: 0;
}

/* On paper nothing scrolls into view, so print the final number. */
@media print {
  .is-counting .final {
    opacity: 1;
  }

  .copy {
    display: none;
  }
}
</style>
