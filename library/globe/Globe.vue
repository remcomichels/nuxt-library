<script setup lang="ts">
import createGlobe from 'cobe'
import type { COBEOptions, Globe } from 'cobe'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

/** Latitude (north is positive) and longitude (east is positive) in degrees. */
type Location = [latitude: number, longitude: number]

const props = withDefaults(defineProps<{
  /** Places on the globe. A `label` is shown next to its dot. */
  markers?: { location: Location, size?: number, color?: string, label?: string }[]
  /** Curved lines between two places. */
  arcs?: { from: Location, to: Location, color?: string }[]
  /** Degrees it turns per second. Negative turns the other way, 0 stands still. */
  speed?: number
  /** Longitude in the middle at the start. */
  longitude?: number
  /** Latitude in the middle at the start. Higher looks down on the north pole. */
  latitude?: number
  /** Degrees the axis leans to the right. */
  tilt?: number
  /** Seconds the globe needs to catch up with the pointer. 0 follows it exactly. */
  smoothing?: number
  /** Seconds until a throw has faded away. 0 stops at once. */
  inertia?: number
  /** Number of dots over the whole sphere. Land shows the ones that fall on it. */
  dots?: number
  /** Colour of the globe, as #rgb or #rrggbb. All colours are hex. */
  color?: string
  /** Colour of markers and arcs without their own colour. */
  markerColor?: string
  /** Colour of the light around the edge. */
  glowColor?: string
  /** 1 is a dark globe with light land, 0 a light globe with dark land. */
  dark?: number
  /** How strongly the land stands out. */
  brightness?: number
  /** Text for screen readers. Names the labelled places by default. */
  label?: string
}>(), {
  markers: () => [],
  arcs: () => [],
  speed: 5,
  longitude: 5,
  latitude: 24,
  tilt: 12,
  smoothing: 0.3,
  inertia: 2,
  dots: 18000,
  color: '#d9d2c5',
  markerColor: '#ff5b2e',
  glowColor: '#4a4038',
  dark: 1,
  brightness: 1.8,
  label: undefined,
})

/** cobe draws the globe at 0.8 of its canvas. This leaves just enough room for the glow. */
const SCALE = 1.08
const RADIUS = 0.8 * SCALE
const MAX_LATITUDE = 70
const RADIANS = Math.PI / 180

const root = ref<HTMLElement>()
const holder = ref<HTMLElement>()
const labels = ref<HTMLElement[]>([])
const ready = ref(false)
const dragging = ref(false)

const { reduced } = useReducedMotion()
const { add } = useRaf()

const labelled = computed(() => props.markers.filter(marker => marker.label))
const ariaLabel = computed(() => props.label
  ?? (labelled.value.length ? `Globe showing ${labelled.value.map(marker => marker.label).join(', ')}` : 'Globe'))

// The point in the middle of the globe, in degrees. `current` is what you see,
// `target` is where it goes, `velocity` is degrees per second.
const target = { longitude: props.longitude, latitude: props.latitude }
const current = { ...target }
const velocity = { longitude: 0, latitude: 0 }
/** Seconds to reach the target. Longer after turnTo() than while dragging. */
let pace = props.smoothing
/** How much of the arcs is drawn, 0–1. */
let drawn = 0
let size = 0
let visible = false
let pointer: { id: number, x: number, y: number } | undefined
let dragged = { longitude: 0, latitude: 0 }

let canvas: HTMLCanvasElement | undefined
let globe: Globe | undefined
let stopLoop: (() => void) | undefined
let cleanUp: (() => void) | undefined

function rgb(hex: string): [number, number, number] {
  const digits = hex.replace('#', '')
  const value = Number.parseInt(digits.length === 3 ? digits.replace(/./g, '$&$&') : digits, 16)
  return [(value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255]
}

const markerOptions = () => props.markers.map(({ location, size = 0.05, color }) =>
  ({ location, size, color: color ? rgb(color) : undefined }))

const arcOptions = () => props.arcs.map(({ from, to, color }) =>
  ({ from, to, color: color ? rgb(color) : undefined, progress: 1 - (1 - drawn) ** 3 }))

const look = (): Partial<COBEOptions> => ({
  markers: markerOptions(),
  arcs: arcOptions(),
  mapSamples: props.dots,
  mapBrightness: props.brightness,
  baseColor: rgb(props.color),
  markerColor: rgb(props.markerColor),
  arcColor: rgb(props.markerColor),
  glowColor: rgb(props.glowColor),
  dark: props.dark,
})

/** The canvas size and the angles, the way cobe wants them. */
function view() {
  const pixels = Math.max(1, Math.round(size * Math.min(2, window.devicePixelRatio)))
  return {
    // Setting a canvas size empties the canvas, so only when it is different.
    ...(canvas?.width === pixels ? {} : { width: pixels, height: pixels }),
    phi: -(current.longitude + 90) * RADIANS,
    theta: current.latitude * RADIANS,
  }
}

function draw(changes: Partial<COBEOptions> = {}): void {
  if (!globe || size === 0) return
  globe.update({ ...view(), ...changes })
  placeLabels()
}

function placeLabels(): void {
  const middle = current.latitude * RADIANS
  const lean = props.tilt * RADIANS
  labelled.value.forEach(({ location }, index) => {
    const element = labels.value[index]
    if (!element) return
    const latitude = location[0] * RADIANS
    const turned = (location[1] - current.longitude) * RADIANS
    // From a place on the sphere to a point on the screen, seen from far away.
    const flatX = Math.cos(latitude) * Math.sin(turned)
    const flatY = Math.sin(latitude) * Math.cos(middle) - Math.cos(latitude) * Math.cos(turned) * Math.sin(middle)
    const depth = Math.sin(latitude) * Math.sin(middle) + Math.cos(latitude) * Math.cos(turned) * Math.cos(middle)
    const x = flatX * Math.cos(lean) + flatY * Math.sin(lean)
    const y = flatY * Math.cos(lean) - flatX * Math.sin(lean)
    const left = size / 2 * (1 + x * RADIUS)
    const top = size / 2 * (1 - y * RADIUS)
    // Sliding from its left to its right end keeps a label inside the globe.
    element.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) translate(${(-50 - 50 * x).toFixed(1)}%, -100%)`
    // Gone before it reaches the edge.
    element.style.opacity = Math.min(1, Math.max(0, depth * 4 - 0.8)).toFixed(2)
  })
}

function tick(_time: number, deltaTime: number): void {
  // After `seconds`, 95% of the distance is covered at any frame rate.
  const step = (seconds: number) => seconds > 0 ? 1 - Math.exp(-3 * deltaTime / (seconds * 1000)) : 1
  let moving = drawn < 1 || props.speed !== 0

  for (const key of ['longitude', 'latitude'] as const) {
    // A quick throw can end before this frame, so also count what is left of it.
    if (pointer || dragged[key] !== 0) {
      // Remember how fast the hand moves, for when it lets go.
      if (deltaTime > 0) {
        velocity[key] += (dragged[key] / deltaTime * 1000 - velocity[key]) * step(0.15)
        dragged[key] = 0
      }
    } else {
      const cruise = key === 'longitude' ? -props.speed : 0
      velocity[key] += (cruise - velocity[key]) * step(props.inertia)
      target[key] += velocity[key] * deltaTime / 1000
    }
    if (key === 'latitude') target[key] = limit(target[key])
    current[key] += (target[key] - current[key]) * step(pace)
    if (Math.abs(target[key] - current[key]) > 0.01 || Math.abs(velocity[key]) > 0.1) moving = true
    else current[key] = target[key]
  }

  if (drawn < 1) {
    drawn = Math.min(1, drawn + deltaTime / 1800)
    draw({ arcs: arcOptions() })
  } else {
    draw()
  }
  if (!moving) stop()
}

const limit = (latitude: number) => Math.min(MAX_LATITUDE, Math.max(-MAX_LATITUDE, latitude))

function stop(): void {
  stopLoop?.()
  stopLoop = undefined
}

/** Call after changing the target: glides there, or jumps with reduced motion. */
function start(): void {
  if (reduced.value) {
    stop()
    Object.assign(current, target)
    Object.assign(velocity, { longitude: 0, latitude: 0 })
    drawn = 1
    draw({ arcs: arcOptions() })
  } else if (visible && globe && !stopLoop) {
    stopLoop = add(tick)
  }
}

/** Turns to a place along the shortest way. */
function turnTo(latitude: number, longitude: number, seconds = 1.6): void {
  const distance = ((longitude - current.longitude) % 360 + 540) % 360 - 180
  target.longitude = current.longitude + distance
  target.latitude = limit(latitude)
  Object.assign(velocity, { longitude: 0, latitude: 0 })
  pace = seconds
  start()
}

function onDown(event: PointerEvent): void {
  if (!globe || pointer || event.button !== 0) return
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
  dragged = { longitude: 0, latitude: 0 }
  Object.assign(target, current)
  Object.assign(velocity, { longitude: 0, latitude: 0 })
  pace = props.smoothing
  dragging.value = true
  holder.value?.setPointerCapture(event.pointerId)
  start()
}

function onMove(event: PointerEvent): void {
  if (event.pointerId !== pointer?.id) return
  // Degrees per pixel at the front of the globe, so it sticks to the pointer.
  const degrees = 1 / (size / 2 * RADIUS * RADIANS)
  const longitude = (pointer.x - event.clientX) * degrees
  const latitude = (event.clientY - pointer.y) * degrees
  pointer.x = event.clientX
  pointer.y = event.clientY
  target.longitude += longitude
  target.latitude = limit(target.latitude + latitude)
  dragged.longitude += longitude
  dragged.latitude += latitude
  start()
}

function onUp(event: PointerEvent): void {
  if (event.pointerId !== pointer?.id) return
  pointer = undefined
  dragging.value = false
  start()
}

function onKey(event: KeyboardEvent): void {
  // Up and down keep scrolling the page.
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
  if (!direction || !globe) return
  event.preventDefault()
  pace = Math.max(props.smoothing, 0.6)
  target.longitude += direction * 20
  start()
}

function create(): void {
  if (globe || !holder.value || size === 0) return
  // A new canvas each time: cobe wraps it in its own element and never unwraps it.
  const element = document.createElement('canvas')
  holder.value.append(element)
  const created = createGlobe(element, {
    ...look(), ...view(), scale: SCALE, devicePixelRatio: 1, diffuse: 1.2, markerElevation: 0, arcHeight: 0.22, arcWidth: 0.6,
  } as COBEOptions)
  // cobe does not say when WebGL is missing. It then leaves the canvas where it was.
  if (element.parentElement === holder.value) {
    element.remove()
    return
  }
  canvas = element
  globe = created
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)
  placeLabels()
  ready.value = true
}

function destroy(): void {
  stop()
  canvas?.removeEventListener('webglcontextlost', onLost)
  canvas?.removeEventListener('webglcontextrestored', onRestored)
  globe?.destroy()
  // Browsers allow only a few WebGL canvases, and clean up old ones late.
  const context = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl')
  context?.getExtension('WEBGL_lose_context')?.loseContext()
  holder.value?.replaceChildren()
  globe = canvas = undefined
  ready.value = false
}

function onLost(event: Event): void {
  // Without this the browser never gives the context back.
  event.preventDefault()
  stop()
  ready.value = false
}

function onRestored(): void {
  destroy()
  create()
  start()
}

onMounted(() => {
  const element = root.value!
  const sizes = new ResizeObserver(() => {
    size = element.clientWidth
    if (globe) draw()
    else if (visible) create()
  })
  const visibility = new IntersectionObserver((entries) => {
    visible = entries.at(-1)!.isIntersecting
    if (!visible) return stop()
    size = element.clientWidth
    create()
    start()
  })
  sizes.observe(element)
  visibility.observe(element)
  cleanUp = () => {
    sizes.disconnect()
    visibility.disconnect()
    destroy()
  }
})
onBeforeUnmount(() => cleanUp?.())

watch(reduced, start)
watch(() => [props.speed, props.inertia], start)
watch(() => props.smoothing, (seconds) => { pace = seconds })
watch(() => [props.latitude, props.longitude] as const, ([latitude, longitude]) => turnTo(latitude, longitude))
// After the labels are in the page, so new ones get a place too.
watch(
  () => [props.markers, props.arcs, props.dots, props.brightness, props.color, props.markerColor, props.glowColor, props.dark, props.tilt],
  () => draw(look()),
  { deep: true, flush: 'post' },
)

defineExpose({ turnTo })
</script>

<template>
  <div
    ref="root"
    class="remco-globe"
    :class="{ 'remco-globe--ready': ready, 'remco-globe--dragging': dragging, 'remco-globe--light': dark < 0.5 }"
    role="img"
    :aria-label="ariaLabel"
    :tabindex="ready ? 0 : undefined"
    @keydown="onKey"
  >
    <div class="remco-globe__fallback" />
    <div
      ref="holder"
      class="remco-globe__sphere"
      :style="{ '--tilt': `${tilt}deg` }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @lostpointercapture="onUp"
    />
    <span v-for="(marker, index) in labelled" :key="index" ref="labels" class="remco-globe__label">{{ marker.label }}</span>
  </div>
</template>

<style scoped>
.remco-globe {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 50%;
}

.remco-globe:focus-visible {
  outline: 2px solid v-bind(markerColor);
  outline-offset: -2px;
}

/* Shown until the real globe is drawn, and when there is no WebGL. */
.remco-globe__fallback {
  position: absolute;
  inset: 6.8%;
  border-radius: 50%;
  background:
    radial-gradient(circle, transparent 55%, v-bind(glowColor)),
    color-mix(in srgb, v-bind(color) 12%, #000);
  transition: opacity 0.6s 0.6s;
}

/* Dots that fade towards the edge. */
.remco-globe__fallback::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle, v-bind(color) 1px, transparent 1.5px) 50% 50% / 9px 9px;
  border-radius: 50%;
  opacity: 0.45;
  mask: radial-gradient(circle at 40% 35%, #000, transparent 68%);
  transition: opacity 0.2s;
}

.remco-globe__sphere {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 50%;
  opacity: 0;
  transition: opacity 0.9s ease-out;
}

.remco-globe--ready .remco-globe__sphere {
  opacity: 1;
  cursor: grab;
  /* Sideways turns the globe, up and down still scrolls the page. */
  touch-action: pan-y;
}

.remco-globe--ready .remco-globe__fallback,
.remco-globe--ready .remco-globe__fallback::after {
  opacity: 0;
}

.remco-globe--dragging .remco-globe__sphere {
  cursor: grabbing;
}

/* Turns the picture inside the circle: turning the circle makes its square box stick out. */
.remco-globe__sphere > :deep(*) {
  rotate: var(--tilt);
}

.remco-globe__sphere :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}

.remco-globe__label {
  position: absolute;
  top: 0;
  left: 0;
  padding: 0 0 0.7em;
  font-size: var(--remco-globe-label-size, 13px);
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  color: var(--remco-globe-label-color, #fff);
  /* An outline like on a paper map, so lines and dots don't run through the text. */
  -webkit-text-stroke: 5px var(--remco-globe-label-outline, #171614);
  paint-order: stroke fill;
  pointer-events: none;
  user-select: none;
  opacity: 0;
}

.remco-globe:not(.remco-globe--ready) .remco-globe__label {
  visibility: hidden;
}

.remco-globe--light .remco-globe__label {
  color: var(--remco-globe-label-color, #171614);
  -webkit-text-stroke-color: var(--remco-globe-label-outline, #fff);
}

.remco-globe--light .remco-globe__fallback {
  background: radial-gradient(circle, transparent 55%, v-bind(glowColor)), v-bind(color);
}

.remco-globe--light .remco-globe__fallback::after {
  filter: brightness(0);
}

@media (prefers-reduced-motion: reduce) {
  .remco-globe__sphere,
  .remco-globe__fallback {
    transition: none;
  }
}
</style>
