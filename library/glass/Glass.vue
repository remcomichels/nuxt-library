<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Blur behind the glass, in px. Browsers that can't bend get 10px more. */
  blur?: number
  /** How far the rim bends what is behind it, in px. Chrome and Edge only. */
  bend?: number
  /** Width of the rim that bends, in px. */
  depth?: number
  /** Rounding of the corners, in px. */
  radius?: number
  /** How much colour the glass has, 0–1. Keeps text readable. */
  tint?: number
  /** Colour strength of what is behind the glass. 1 leaves it as it is. */
  saturation?: number
  /** Strength of the light that follows the pointer, 0–1. */
  highlight?: number
  /** Seconds the light needs to catch up with the pointer. 0 follows it exactly. */
  smoothing?: number
}>(), {
  blur: 1,
  bend: 48,
  depth: 30,
  radius: 32,
  tint: 0.6,
  saturation: 1.5,
  highlight: 0.5,
  smoothing: 0.25,
})

/* ---------- The bending: an SVG filter, fed with a picture of the rim ---------- */

const MAX_MAP_PIXELS = 250_000

const root = ref<HTMLElement>()
const lens = ref<HTMLElement>()
const filterId = useId()
const bends = ref(false)
const size = shallowRef({ width: 0, height: 0 })
const map = ref('')
let observer: ResizeObserver | undefined
let mapTimer: ReturnType<typeof setTimeout> | undefined

const filter = computed(() => {
  const saturate = `saturate(${props.saturation})`
  return bends.value && map.value
    ? `blur(${props.blur}px) url("#${filterId}") ${saturate}`
    : `blur(${props.blur + 10}px) ${saturate}`
})
// Bending further than the glass is wide would show pixels from outside it.
const shift = computed(() => Math.min(props.bend, size.value.width, size.value.height))

/**
 * Safari and Firefox accept url() in backdrop-filter but don't draw it, so
 * CSS.supports() alone is not enough. Only Chromium has this list of brands,
 * and Chrome on iOS, which is Safari inside, rightly doesn't.
 */
function canBend(): boolean {
  const { userAgentData } = navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }
  return CSS.supports('backdrop-filter', 'url("#a")')
    && !!userAgentData?.brands.some(({ brand }) => brand === 'Chromium')
}

/**
 * Draws which way each pixel looks: red is left/right, green is up/down, and
 * the middle value means straight through. The rim is round like a lens, so it
 * looks inwards, further and further towards the edge.
 */
function drawMap(): void {
  const { width, height } = size.value
  if (!width || !height) return
  // Large glass gets a smaller picture. The browser stretches it smoothly.
  const zoom = Math.min(1, Math.sqrt(MAX_MAP_PIXELS / (width * height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * zoom))
  canvas.height = Math.max(1, Math.round(height * zoom))
  const context = canvas.getContext('2d')
  if (!context) return

  const halfWidth = width / 2
  const halfHeight = height / 2
  const depth = Math.max(1, Math.min(props.depth, halfWidth, halfHeight))
  // Corners at least as round as the rim is wide, or a crease shows in them.
  const radius = Math.min(Math.max(props.radius, depth), halfWidth, halfHeight)
  const image = context.createImageData(canvas.width, canvas.height)

  for (let row = 0, index = 0; row < canvas.height; row++) {
    const y = (row + 0.5) / canvas.height * height - halfHeight
    for (let column = 0; column < canvas.width; column++, index += 4) {
      const x = (column + 0.5) / canvas.width * width - halfWidth
      // Distance to the straight part of the sides. Both positive: in a corner.
      const cornerX = Math.abs(x) - halfWidth + radius
      const cornerY = Math.abs(y) - halfHeight + radius
      const outX = Math.max(cornerX, 0)
      const outY = Math.max(cornerY, 0)
      const out = Math.hypot(outX, outY)
      const toEdge = radius - out - Math.min(Math.max(cornerX, cornerY), 0)
      const rim = Math.min(1, Math.max(0, 1 - toEdge / depth))
      const amount = out > 0 ? rim * rim / out : 0
      image.data[index] = 127.5 - Math.sign(x) * outX * amount * 127.5
      image.data[index + 1] = 127.5 - Math.sign(y) * outY * amount * 127.5
      image.data[index + 2] = 128
      image.data[index + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  map.value = canvas.toDataURL()
}

/** While someone drags the window, the old map stretches along. */
function drawMapSoon(): void {
  clearTimeout(mapTimer)
  mapTimer = setTimeout(drawMap, 100)
}

onMounted(() => {
  if (!lens.value || !canBend()) return
  bends.value = true
  observer = new ResizeObserver((entries) => {
    const { width, height } = entries.at(-1)!.contentRect
    size.value = { width, height }
    if (map.value) drawMapSoon()
    else drawMap()
  })
  observer.observe(lens.value)
})
watch(() => [props.radius, props.depth], () => { if (bends.value) drawMap() })
onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(mapTimer)
})

/* ---------- The light that follows the pointer ---------- */

const { add } = useRaf()
const { reduced } = useReducedMotion()

// `glow` is 1 while the pointer is on the glass.
const target = { x: 0, y: 0, glow: 0 }
const current = { x: 0, y: 0, glow: 0 }
let stopLoop: (() => void) | undefined

function drawLight(): void {
  // One light on the surface and one in the edge.
  for (const light of root.value?.querySelectorAll<HTMLElement>(':scope > [aria-hidden] > .remco-glass__light') ?? []) {
    light.style.transform = `translate(${current.x.toFixed(1)}px, ${current.y.toFixed(1)}px) translate(-50%, -50%)`
    light.style.opacity = String(Number(current.glow.toFixed(3)))
  }
}

function tick(_time: number, deltaTime: number): void {
  // After `smoothing` seconds, 95% of the distance is covered at any frame rate.
  const step = props.smoothing > 0 ? 1 - Math.exp(-3 * deltaTime / (props.smoothing * 1000)) : 1
  let moving = false
  for (const key of ['x', 'y', 'glow'] as const) {
    current[key] += (target[key] - current[key]) * step
    if (Math.abs(target[key] - current[key]) > (key === 'glow' ? 0.004 : 0.2)) moving = true
    else current[key] = target[key]
  }
  drawLight()
  if (!moving) stop()
}

function start(): void {
  stopLoop ??= add(tick)
}

function stop(): void {
  stopLoop?.()
  stopLoop = undefined
}

function onPointer(event: PointerEvent): void {
  if (reduced.value || props.highlight <= 0 || event.pointerType === 'touch' || !root.value) return
  const rect = root.value.getBoundingClientRect()
  target.x = event.clientX - rect.left
  target.y = event.clientY - rect.top
  target.glow = 1
  // Light up where the pointer comes in, not where it left last time.
  if (current.glow === 0) Object.assign(current, { x: target.x, y: target.y })
  start()
}

function onLeave(): void {
  if (target.glow === 0) return
  target.glow = 0
  start()
}

watch([reduced, () => props.highlight > 0], () => {
  target.glow = current.glow = 0
  drawLight()
  stop()
})
onBeforeUnmount(stop)
</script>

<template>
  <div
    ref="root"
    class="remco-glass"
    :style="{ 'borderRadius': `${radius}px`, '--glass-filter': filter, '--glass-tint': tint, '--glass-depth': `${depth}px` }"
    @pointerenter="onPointer"
    @pointermove="onPointer"
    @pointerleave="onLeave"
    @pointercancel="onLeave"
  >
    <svg v-if="map" class="remco-glass__filter" aria-hidden="true">
      <filter
        :id="filterId"
        x="0"
        y="0"
        :width="size.width"
        :height="size.height"
        filterUnits="userSpaceOnUse"
        color-interpolation-filters="sRGB"
      >
        <feImage :href="map" x="0" y="0" :width="size.width" :height="size.height" preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" :scale="shift * 2" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
    <div ref="lens" class="remco-glass__lens" aria-hidden="true" />
    <div class="remco-glass__surface" aria-hidden="true">
      <div class="remco-glass__tint" />
    </div>
    <div v-if="highlight > 0" class="remco-glass__surface" :style="{ opacity: highlight * 0.5 }" aria-hidden="true">
      <div class="remco-glass__light" />
    </div>
    <div class="remco-glass__edge" aria-hidden="true" />
    <div v-if="highlight > 0" class="remco-glass__edge remco-glass__edge--lit" :style="{ opacity: highlight }" aria-hidden="true">
      <div class="remco-glass__light" />
    </div>
    <slot />
  </div>
</template>

<style scoped>
.remco-glass {
  /* Keeps the layers below behind your content, but not behind the page. */
  isolation: isolate;
  box-shadow: 0 18px 50px -12px var(--remco-glass-shadow, rgb(0 0 0 / 45%));
}

/* No weight, so your own class can make the glass fixed or sticky. */
:where(.remco-glass) {
  position: relative;
}

.remco-glass__filter {
  position: absolute;
  width: 0;
  height: 0;
}

.remco-glass__lens,
.remco-glass__surface,
.remco-glass__edge {
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  pointer-events: none;
}

.remco-glass__surface {
  overflow: hidden;
}

/* Almost solid, unless the browser can blur what is behind it. */
.remco-glass__tint {
  position: absolute;
  inset: 0;
  opacity: 0.94;
  background: var(--remco-glass-tint, #0d1016);
}

@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
  .remco-glass__lens {
    -webkit-backdrop-filter: var(--glass-filter);
    backdrop-filter: var(--glass-filter);
  }

  /* Clear at the rim, where it bends, and full colour under the text. */
  .remco-glass__tint {
    inset: calc(var(--glass-depth) * 0.8);
    border-radius: 8px;
    opacity: var(--glass-tint);
    box-shadow: 0 0 calc(var(--glass-depth) * 0.4) calc(var(--glass-depth) * 0.5) var(--remco-glass-tint, #0d1016);
  }
}

/* Not written as "not (…)" above: browsers that don't know this would get no glass. */
@media (prefers-reduced-transparency: reduce) {
  .remco-glass__lens {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }

  .remco-glass__tint {
    inset: 0;
    opacity: 0.94;
  }
}

/* A hairline that catches light at the top left and bottom right. */
.remco-glass__edge {
  padding: 1px;
  background: linear-gradient(135deg, var(--remco-glass-light, #fff), transparent 38% 62%, var(--remco-glass-light, #fff));
  opacity: 0.65;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
}

.remco-glass__edge--lit {
  overflow: hidden;
  background: none;
}

.remco-glass__light {
  position: absolute;
  top: 0;
  left: 0;
  width: 320px;
  height: 320px;
  opacity: 0;
  background: radial-gradient(closest-side, var(--remco-glass-light, #fff), transparent);
}
</style>
