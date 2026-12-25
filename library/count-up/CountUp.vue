<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** The number to end on. */
  value: number
  from?: number
  /** Seconds. */
  duration?: number
  ease?: 'none' | 'power2.out' | 'power4.out' | 'power2.inOut'
  decimals?: number
  prefix?: string
  suffix?: string
  /** Language code for separators, such as 'en-US' or 'nl-NL'. */
  locale?: string
}>(), {
  from: 0,
  duration: 2,
  ease: 'power2.out',
  decimals: 0,
  prefix: '',
  suffix: '',
  locale: 'en-US',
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
const start = ref(props.from)
const current = ref(props.value)
let progress = 0
let visible = false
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

function format(number: number): string {
  // Rounding first and adding 0 turns "-0" into "0".
  const rounded = Number(number.toFixed(places.value)) + 0
  return `${props.prefix}${formatter.value.format(rounded)}${props.suffix}`
}

function pause(): void {
  stopLoop?.()
  stopLoop = undefined
}

function resume(): void {
  if (counting.value && visible) stopLoop ??= add(step)
}

function finish(): void {
  pause()
  counting.value = false
  current.value = props.value
}

function countFrom(number: number): void {
  if (reduced.value || number === props.value) return finish()
  progress = 0
  start.value = number
  current.value = number
  counting.value = true
  resume()
}

function step(_time: number, deltaTime: number): void {
  progress = props.duration > 0 ? progress + deltaTime / 1000 / props.duration : 1
  if (progress >= 1) return finish()
  const ease = EASES[props.ease] ?? EASES['power2.out']
  current.value = start.value + (props.value - start.value) * ease(progress)
}

onMounted(() => {
  countFrom(props.from)
  observer = new IntersectionObserver((entries) => {
    visible = entries.at(-1)?.isIntersecting ?? false
    if (visible) resume()
    else pause()
  })
  if (root.value) observer.observe(root.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  pause()
})

watch(() => props.value, () => countFrom(current.value))
// These only show during a count, so changing them plays it again.
watch(() => [props.from, props.duration, props.ease], () => countFrom(props.from))
watch(reduced, (isReduced) => { if (isReduced) finish() })
</script>

<template>
  <span ref="root" class="remco-count-up" :class="{ 'is-counting': counting }">
    <!-- Always the final number: for screen readers, search engines and the width. -->
    <span class="final">{{ format(value) }}</span>
    <template v-if="counting">
      <!-- Keeps the width steady when the first number is the wider one. -->
      <span class="copy start" aria-hidden="true">{{ format(start) }}</span>
      <span class="copy" aria-hidden="true">{{ format(current) }}</span>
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
.start {
  opacity: 0;
}

.copy {
  pointer-events: none;
  user-select: none;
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
