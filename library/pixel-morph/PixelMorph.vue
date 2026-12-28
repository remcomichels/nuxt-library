<script setup lang="ts">
import { Comment, computed, Fragment, onBeforeUnmount, onMounted, ref, Text, useSlots, watch } from 'vue'
import type { VNode } from 'vue'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'

const props = withDefaults(defineProps<{
  /** Which image is shown. 0 is the first one. */
  active?: number
  /** `none`: only `active` changes the image. `hover`: pointing, keyboard focus and a tap show the next one. */
  trigger?: 'none' | 'hover'
  /** Seconds the change takes. */
  duration?: number
  /** Size of the largest blocks, in px. */
  pixelSize?: number
  /** How far the blocks slide, in blocks. */
  shift?: number
  /** The way the change moves across the image. */
  direction?: 'right' | 'left' | 'up' | 'down' | 'center' | 'scatter'
  /** Any CSS easing. */
  ease?: string
}>(), {
  active: 0,
  trigger: 'none',
  duration: 1.4,
  pixelSize: 56,
  shift: 2,
  direction: 'right',
  ease: 'cubic-bezier(0.35, 0.15, 0.5, 0.95)',
})

const DIRECTIONS = { right: [1, 0], left: [-1, 0], up: [0, 1], down: [0, -1], center: [0, 0], scatter: [0, 0] }

const VERTEX = 'attribute vec2 corner; void main() { gl_Position = vec4(corner, 0., 1.); }'

const FRAGMENT = `
precision highp float;
uniform sampler2D before;
uniform sampler2D after;
uniform vec2 size;       // of the canvas, in canvas pixels
uniform vec2 direction;
uniform float block;     // the largest block, in canvas pixels
uniform float shift;
uniform float centered;  // 1 when the change starts in the middle
uniform float scatter;   // 1 when it starts everywhere
uniform float progress;

const float SPREAD = 1.; // how long the last block waits for the first one
const float STEPS = 4.;   // how often a block doubles in size

float random(vec2 seed) {
  vec2 p = fract(seed * vec2(.1031, .1130));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13);
}

void main() {
  vec2 point = gl_FragCoord.xy - size * .5;

  // When is it this part's turn? 0 is first, 1 is last.
  vec2 cell = floor(point / block);
  vec2 place = (cell + .5) * block / size;
  float order = dot(place, direction) + .5;
  order = mix(order, length(place) * 1.41, centered);
  order = mix(order, random(cell + 40.), max(scatter, .3));
  float turn = clamp(progress * (1. + SPREAD) - clamp(order, 0., 1.) * SPREAD, 0., 1.);

  // Blocks double in size until halfway, and then halve again.
  float wave = 1. - abs(turn * 2. - 1.);
  float unit = block * exp2(-floor((1. - wave) * (STEPS + .99)));
  vec2 id = floor(point / unit);
  float chance = random(id + unit);

  // They slide along with the change, some further than others.
  vec2 way = mix(direction, vec2(chance > .5 ? 1. : -1., 0.), max(centered, scatter));
  vec2 slide = way * chance * wave * wave * shift * block;
  vec2 spot = ((id + .5) * unit - slide) / size + .5;
  vec4 oldColor = texture2D(before, spot);
  vec4 newColor = texture2D(after, spot);

  // Dark blocks change first. The new colour grows from the middle of each block.
  float light = dot(oldColor.rgb, vec3(.3, .59, .11));
  float grown = (turn - .2 - .35 * mix(chance, light, .6)) / .25;
  grown = grown < .1 ? 0. : grown > .85 ? 1.01 : grown; // no dots and hairlines
  vec2 inside = abs(fract(point / unit) - .5) * 2.;
  vec4 blocks = max(inside.x, inside.y) < grown ? newColor : oldColor;

  // The untouched image, at the very start and end.
  vec2 here = gl_FragCoord.xy / size;
  vec4 sharp = turn < .5 ? texture2D(before, here) : texture2D(after, here);
  gl_FragColor = mix(sharp, blocks, smoothstep(0., .12, wave));
}`

const slots = useSlots()
const { add } = useRaf()
const { reduced } = useReducedMotion()

const root = ref<HTMLElement>()
/** The image that people and screen readers get. During a change it is the new one already. */
const shown = ref(props.active)
const playing = ref(false)
const fading = ref(false)
/** Nothing around the images takes focus, so the component does. */
const focusable = ref(false)
const label = ref('')
const hovered = ref(false)
const focused = ref(false)
const tapped = ref(false)

const wanted = computed(() => {
  const next = props.trigger === 'hover' && (hovered.value || focused.value || tapped.value)
  return props.active + (next ? 1 : 0)
})

// The change runs from image `from` (time 0) to image `to` (time 1), or back.
// `from` is undefined when it started from a picture halfway another change.
let from: number | undefined
let to = 0
let time = 0
let heading = 1
let speed = 1

let renderer: ReturnType<typeof createRenderer>
let stopLoop: (() => void) | undefined
let host: Element | undefined
let visibility: IntersectionObserver | undefined
let resizes: ResizeObserver | undefined
let onScreen = false
let request = 0

/** The elements in the slot, also those from a v-for. */
function images(nodes = slots.default?.() ?? []): VNode[] {
  return nodes.flatMap((node) => {
    if (node.type === Fragment) return images(node.children as VNode[])
    return node.type === Comment || node.type === Text ? [] : [node]
  })
}

const wrap = (index: number, count: number) => ((index % count) + count) % count
const count = () => root.value?.querySelectorAll('.remco-pixel-morph__layer').length || 1
const imageAt = (index: number) => root.value?.children[index]?.querySelector('img') ?? undefined

/** The browser itself turns any CSS easing into numbers. */
const curve = computed(() => {
  const easing = CSS.supports('transition-timing-function', props.ease) ? props.ease : 'ease-in-out'
  const animation = new Animation(new KeyframeEffect(null, null, { duration: 1000, easing, fill: 'both' }))
  animation.pause()
  return (at: number) => {
    animation.currentTime = at * 1000
    return animation.effect?.getComputedTiming().progress ?? at
  }
})

/** Draws an image like object-fit: cover does, at the size of the canvas. */
function cover(image: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const context = canvas.getContext('2d')
  const imageWidth = image.naturalWidth || width
  const imageHeight = image.naturalHeight || height
  const scale = Math.max(width / imageWidth, height / imageHeight)
  const [x = 50, y = 50] = getComputedStyle(image).objectPosition.split(' ').map(part => part.endsWith('%') ? Number.parseFloat(part) : 50)
  if (context) context.imageSmoothingQuality = 'high'
  context?.drawImage(image, (width - imageWidth * scale) * x / 100, (height - imageHeight * scale) * y / 100, imageWidth * scale, imageHeight * scale)
  return canvas
}

/** Everything WebGL. Returns undefined when the browser can't do it. */
function createRenderer(parent: HTMLElement) {
  const canvas = document.createElement('canvas')
  canvas.className = 'remco-pixel-morph__canvas'
  canvas.setAttribute('aria-hidden', 'true')
  const gl = canvas.getContext('webgl', { antialias: false, depth: false })
  const program = gl?.createProgram()
  if (!gl || !program) return

  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)

  // One triangle that covers the whole canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'corner')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)

  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const uniforms = Object.fromEntries(['size', 'direction', 'block', 'shift', 'centered', 'scatter', 'progress'].map(name => [name, uniform(name)]))
  ;['before', 'after'].forEach((name, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.uniform1i(uniform(name), unit)
  })

  const loaded = ['', '']
  const onLost = () => { finish(); release() }
  canvas.addEventListener('webglcontextlost', onLost)
  parent.append(canvas)

  return {
    resize() {
      const ratio = Math.min(2, window.devicePixelRatio)
      const width = Math.max(1, Math.round(parent.clientWidth * ratio))
      const height = Math.max(1, Math.round(parent.clientHeight * ratio))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      gl.viewport(0, 0, width, height)
    },
    /** Puts an image in place 0 (before) or 1 (after). Throws for images from another site without CORS. */
    load(place: 0 | 1, image: HTMLImageElement) {
      const key = [image.currentSrc, canvas.width, canvas.height, getComputedStyle(image).objectPosition].join()
      if (loaded[place] === key) return
      loaded[place] = ''
      gl.activeTexture(gl.TEXTURE0 + place)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cover(image, canvas.width, canvas.height))
      loaded[place] = key
    },
    /** Makes the picture of this moment the start of the next change. */
    freeze() {
      this.draw()
      loaded[0] = ''
      gl.activeTexture(gl.TEXTURE0)
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, canvas.width, canvas.height, 0)
    },
    draw() {
      const { size, direction, block, shift, centered, scatter, progress } = uniforms
      const [x = 0, y = 0] = DIRECTIONS[props.direction] ?? []
      gl.uniform2f(size!, canvas.width, canvas.height)
      gl.uniform2f(direction!, x, y)
      gl.uniform1f(block!, Math.max(4, props.pixelSize * canvas.width / (parent.clientWidth || 1)))
      gl.uniform1f(shift!, props.shift)
      gl.uniform1f(centered!, props.direction === 'center' ? 1 : 0)
      gl.uniform1f(scatter!, props.direction === 'scatter' ? 1 : 0)
      gl.uniform1f(progress!, curve.value(time))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    remove() {
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.remove()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

/** Browsers allow about 16 WebGL canvases per page, so give it back when it is not needed. */
function release(): void {
  renderer?.remove()
  renderer = undefined
}

function tick(_time: number, deltaTime: number): void {
  // Turning around takes a moment, like something with weight.
  speed += (heading - speed) * (1 - Math.exp(-deltaTime / 90))
  time = Math.min(1, Math.max(0, time + speed * deltaTime / Math.max(1, props.duration * 1000)))
  renderer?.draw()
  if (time === (heading === 1 ? 1 : 0)) finish()
}

function finish(): void {
  stopLoop?.()
  stopLoop = undefined
  playing.value = false
}

async function change(): Promise<void> {
  const current = ++request
  const next = wrap(wanted.value, count())
  if (playing.value && (next === to || next === from)) {
    heading = next === to ? 1 : -1
    shown.value = next
    return
  }
  const old = wrap(shown.value, count())
  if (next === old) return

  let ready = false
  if (onScreen && !reduced.value) {
    try {
      await Promise.all([imageAt(old), imageAt(next)].map(image => image?.decode()))
      if (current !== request) return
      ready = prepare(old, next)
    } catch {
      // A broken image, or one from another site without CORS.
      if (current !== request) return
    }
  }
  if (ready) {
    fading.value = false
    playing.value = true
    stopLoop ??= add(tick)
  } else {
    // After a half-finished change there is no image under the canvas to fade from.
    fading.value = !playing.value
    finish()
    from = undefined
    to = next
  }
  shown.value = next
}

/** Loads both images and draws the first frame, so nothing flashes. */
function prepare(old: number, next: number): boolean {
  const oldImage = imageAt(old)
  const nextImage = imageAt(next)
  if (!root.value || !oldImage || !nextImage) return false
  renderer ??= createRenderer(root.value)
  if (!renderer) return false

  if (playing.value) {
    renderer.freeze()
    renderer.load(1, nextImage)
    from = undefined
    to = next
  } else {
    // Going back to where it came from plays the same change in reverse.
    const back = next === from && old === to
    if (!back) [from, to] = [old, next]
    renderer.resize()
    renderer.load(back ? 1 : 0, oldImage)
    renderer.load(back ? 0 : 1, nextImage)
    if (back) {
      time = 1
      heading = speed = -1
      renderer.draw()
      return true
    }
  }
  time = 0
  heading = speed = 1
  renderer.draw()
  return true
}

function onResize(): void {
  if (!playing.value || !renderer) return
  const before = from === undefined ? undefined : imageAt(from)
  const after = imageAt(to)
  try {
    renderer.resize()
    if (before) renderer.load(0, before)
    if (after) renderer.load(1, after)
    renderer.draw()
  } catch {
    finish()
  }
}

const updateLabel = () => { label.value = imageAt(wrap(shown.value, count()))?.alt ?? '' }

const onEnter = (event: Event) => { if ((event as PointerEvent).pointerType !== 'touch') hovered.value = true }
const onLeave = () => { hovered.value = false }
// Only for the keyboard: a click or tap also gives focus.
const onFocus = (event: Event) => { focused.value = (event.target as Element).matches(':focus-visible') }
const onBlur = () => { focused.value = false }
const onClick = (event: Event) => { if ((event as PointerEvent).pointerType === 'touch') tapped.value = !tapped.value }
const LISTENERS = { pointerenter: onEnter, pointerleave: onLeave, focusin: onFocus, focusout: onBlur, click: onClick }

onMounted(() => {
  if (!root.value) return
  // Inside a link or button, all of it reacts.
  const parent = root.value.parentElement?.closest('a, button, [tabindex]')
  focusable.value = !parent
  host = parent ?? root.value
  for (const [name, listener] of Object.entries(LISTENERS)) host.addEventListener(name, listener)

  to = wrap(shown.value, count())
  updateLabel()
  visibility = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)?.isIntersecting ?? false
    if (onScreen) return
    finish()
    release()
  })
  visibility.observe(root.value)
  resizes = new ResizeObserver(onResize)
  resizes.observe(root.value)
})

watch(wanted, change)
watch(shown, updateLabel)
watch(reduced, (isReduced) => { if (isReduced) { finish(); release() } })

onBeforeUnmount(() => {
  request++
  for (const [name, listener] of Object.entries(LISTENERS)) host?.removeEventListener(name, listener)
  visibility?.disconnect()
  resizes?.disconnect()
  finish()
  release()
})
</script>

<template>
  <div
    ref="root"
    class="remco-pixel-morph"
    :data-playing="playing || undefined"
    :data-fading="fading || undefined"
    :tabindex="focusable && trigger === 'hover' ? 0 : undefined"
    :role="focusable && trigger === 'hover' ? 'group' : undefined"
    :aria-label="focusable && trigger === 'hover' && label ? label : undefined"
  >
    <div
      v-for="(image, index) in images()"
      :key="index"
      class="remco-pixel-morph__layer"
      :data-shown="index === wrap(shown, images().length) || undefined"
    >
      <component :is="image" />
    </div>
  </div>
</template>

<style scoped>
.remco-pixel-morph {
  isolation: isolate;
  position: relative;
  display: block;
  overflow: hidden;
}

/* The first image sets the size of the frame, unless you give the frame a size yourself. */
.remco-pixel-morph__layer {
  height: 100%;
  opacity: 0;
  visibility: hidden;
}

.remco-pixel-morph__layer:not(:first-child) {
  position: absolute;
  inset: 0;
}

.remco-pixel-morph__layer[data-shown] {
  z-index: 1;
  opacity: 1;
  visibility: visible;
}

/* During a change the canvas shows the picture. The image stays there for screen readers. */
.remco-pixel-morph[data-playing] > .remco-pixel-morph__layer {
  opacity: 0;
}

/* Reduced motion or no WebGL: the new image fades in over the old one. */
.remco-pixel-morph[data-fading] > .remco-pixel-morph__layer {
  transition: opacity 0s 0.3s, visibility 0s 0.3s;
}

.remco-pixel-morph[data-fading] > .remco-pixel-morph__layer[data-shown] {
  transition: opacity 0.3s;
}

.remco-pixel-morph__layer :deep(picture) {
  display: contents;
}

.remco-pixel-morph__layer :deep(img) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.remco-pixel-morph > :deep(.remco-pixel-morph__canvas) {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  visibility: hidden;
  pointer-events: none;
}

.remco-pixel-morph[data-playing] > :deep(.remco-pixel-morph__canvas) {
  visibility: visible;
}
</style>
