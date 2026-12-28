<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { isDark, onColorScheme } from '../_shared/colorScheme'
import { useRaf } from '../_shared/useRaf'
import { useReducedMotion } from '../_shared/useReducedMotion'
import { useMetal } from './metalRenderer'
import type { Metal, Rgb, Shape } from './metalRenderer'

const props = withDefaults(defineProps<{
  look?: 'ring' | 'solid' | 'text'
  tone?: 'silver' | 'gold' | 'copper' | 'graphite'
  color?: string
  rainbow?: number
  thickness?: number
  radius?: number
  speed?: number
  scale?: number
  glow?: number
  reflect?: string
  pull?: number
}>(), {
  look: 'ring',
  tone: 'silver',
  color: '',
  rainbow: 0.5,
  thickness: 3,
  radius: 99,
  speed: 1,
  scale: 1,
  glow: 0.6,
  reflect: '',
  pull: 1,
})

/** Room around the shape for the halo and the light on the neighbours, in px. */
const ROOM = 48
/** From this far the pointer can be felt, in px. */
const NEAR = 40
const TONES: Record<string, { light: Rgb, dark: Rgb }> = {
  silver: { light: [1, 1, 1], dark: [0.13, 0.14, 0.17] },
  gold: { light: [1, 0.87, 0.55], dark: [0.36, 0.19, 0.03] },
  copper: { light: [1, 0.78, 0.64], dark: [0.32, 0.11, 0.05] },
  graphite: { light: [0.52, 0.54, 0.6], dark: [0.04, 0.04, 0.05] },
}

const root = useTemplateRef<HTMLSpanElement>('root')
const content = useTemplateRef<HTMLSpanElement>('content')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const ready = ref(false)
const { reduced } = useReducedMotion()
const raf = useRaf()

const room = computed(() => props.look === 'text' ? 6 : ROOM)
const style = computed(() => ({
  '--radius': `${props.radius}px`,
  '--thickness': `${props.thickness}px`,
  '--room': `${room.value}px`,
}))

let context: CanvasRenderingContext2D | null = null
let metal: Metal | undefined
let size = { width: 0, height: 0, density: 1 }
let colors = TONES.silver!
let neighbours: Shape[] = []
let letters: HTMLCanvasElement | undefined
let lettersVersion = 0
/** Every piece starts at another moment, so two buttons don't move alike. */
let time = 0
const pointer = { x: 0, y: 0, force: 0, target: 0 }
let removeFrame: (() => void) | undefined
let visible = false

/** Any CSS colour as red, green and blue from 0 to 1. */
function readColor(color: string): Rgb | undefined {
  if (!color || !CSS.supports('color', color)) return
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!pixel) return
  pixel.fillStyle = color
  pixel.fillRect(0, 0, 1, 1)
  const [red = 0, green = 0, blue = 0] = pixel.getImageData(0, 0, 1, 1).data
  return [red / 255, green / 255, blue / 255]
}

/** Draws the words where the browser put them, also when they take more lines. */
function writeLetters(): void {
  if (!content.value || !root.value) return
  letters ??= document.createElement('canvas')
  letters.width = Math.round(size.width * size.density)
  letters.height = Math.round(size.height * size.density)
  const pen = letters.getContext('2d')
  if (!pen) return
  const origin = root.value.getBoundingClientRect()
  pen.setTransform(size.density, 0, 0, size.density, 0, 0)
  pen.fillStyle = '#fff'
  const range = document.createRange()
  const walker = document.createTreeWalker(content.value, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const looks = getComputedStyle(node.parentElement!)
    pen.font = `${looks.fontStyle} ${looks.fontWeight} ${looks.fontSize} ${looks.fontFamily}`
    if ('letterSpacing' in pen) pen.letterSpacing = looks.letterSpacing === 'normal' ? '0px' : looks.letterSpacing
    for (const { 0: word, index } of node.data.matchAll(/\S+/g)) {
      range.setStart(node, index)
      range.setEnd(node, index + word.length)
      const box = range.getBoundingClientRect()
      const shown = looks.textTransform === 'uppercase' ? word.toUpperCase() : looks.textTransform === 'lowercase' ? word.toLowerCase() : word
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText(shown)
      pen.fillText(shown, box.left - origin.left + room.value, box.top - origin.top + room.value + (box.height - up - down) / 2 + up)
    }
  }
  lettersVersion++
}

function findNeighbours(): void {
  neighbours = []
  if (!props.reflect || !root.value) return
  let found: Element[] = []
  try {
    found = [...root.value.parentElement?.querySelectorAll(props.reflect) ?? []]
  } catch { /* Not a selector (yet), for example while someone is typing it. */ }
  const own = root.value.getBoundingClientRect()
  neighbours = found.filter(element => !root.value!.contains(element) && !element.contains(root.value!)).slice(0, 4).map((element) => {
    const box = element.getBoundingClientRect()
    return {
      x: box.left + box.width / 2 - own.left - own.width / 2,
      y: box.top + box.height / 2 - own.top - own.height / 2,
      width: box.width,
      height: box.height,
      radius: Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0,
    }
  })
}

function layout(): void {
  if (!root.value || !canvas.value) return
  const width = root.value.offsetWidth + room.value * 2
  const height = root.value.offsetHeight + room.value * 2
  const density = Math.min(2, window.devicePixelRatio || 1)
  if (width !== size.width || height !== size.height || density !== size.density) {
    size = { width, height, density }
    canvas.value.width = Math.round(width * density)
    canvas.value.height = Math.round(height * density)
  }
  const own = readColor(props.color)
  colors = own
    ? { light: own.map(part => part + (1 - part) * 0.35) as Rgb, dark: own.map(part => part * 0.2) as Rgb }
    : TONES[props.tone] ?? TONES.silver!
  // There is text on solid metal, so that stays light, or dark for graphite.
  if (props.look === 'solid') {
    const { light, dark } = colors
    colors = props.tone === 'graphite' && !own
      ? { light: light.map(part => part * 0.65) as Rgb, dark }
      : { light, dark: dark.map((part, i) => part + (light[i]! - part) * 0.6) as Rgb }
  }
  // Letters may not disappear into the page.
  if (props.look === 'text') {
    const { light, dark } = colors
    colors = isDark(root.value)
      ? { light, dark: dark.map((part, i) => part + (light[i]! - part) * 0.2) as Rgb }
      : { light: light.map((part, i) => dark[i]! + (part - dark[i]!) * 0.62) as Rgb, dark }
  }
  findNeighbours()
  if (props.look === 'text') writeLetters()
  draw()
}

function draw(): void {
  if (!context || !metal || !size.width) return
  ready.value = metal.draw(context, {
    ...size,
    ...colors,
    look: props.look,
    shape: { x: 0, y: 0, width: size.width - room.value * 2, height: size.height - room.value * 2, radius: props.radius },
    thickness: props.thickness,
    time,
    rainbow: props.rainbow,
    glow: props.glow,
    scale: Math.max(0.1, props.scale),
    pointer,
    neighbours,
    letters: props.look === 'text' ? letters : undefined,
    lettersVersion,
  })
}

function frame(_time: number, deltaTime: number): void {
  const before = pointer.force
  pointer.force += (pointer.target - pointer.force) * (1 - Math.exp(-deltaTime / 90))
  if (Math.abs(pointer.target - pointer.force) < 0.002) pointer.force = pointer.target
  time += deltaTime / 1000 * props.speed
  if (props.speed > 0 || before > 0 || pointer.force > 0) draw()
}

function update(): void {
  const moving = visible && !reduced.value
  if (moving) removeFrame ??= raf.add(frame)
  else {
    removeFrame?.()
    removeFrame = undefined
    pointer.force = pointer.target = 0
  }
}

function onPointer(event: PointerEvent): void {
  if (!visible || !root.value || event.pointerType === 'touch' || props.look === 'text') return
  const box = root.value.getBoundingClientRect()
  const x = event.clientX - box.left - box.width / 2
  const y = event.clientY - box.top - box.height / 2
  const away = Math.hypot(Math.max(0, Math.abs(x) - box.width / 2), Math.max(0, Math.abs(y) - box.height / 2))
  pointer.target = away < NEAR ? props.pull * (1 - away / NEAR) : 0
  if (pointer.target > 0) Object.assign(pointer, { x, y })
}

let sizes: ResizeObserver | undefined
let sight: IntersectionObserver | undefined
let words: MutationObserver | undefined
let stopColorScheme: (() => void) | undefined
let mounted = false
onMounted(() => {
  if (!root.value || !canvas.value) return
  mounted = true
  context = canvas.value.getContext('2d')
  metal = useMetal()
  time = Math.random() * 60
  sizes = new ResizeObserver(layout)
  sizes.observe(root.value)
  if (root.value.parentElement) sizes.observe(root.value.parentElement)
  words = new MutationObserver(() => { if (props.look === 'text') layout() })
  words.observe(content.value!, { characterData: true, childList: true, subtree: true })
  sight = new IntersectionObserver((entries) => {
    visible = entries.at(-1)!.isIntersecting
    update()
  }, { rootMargin: '50px' })
  sight.observe(root.value)
  stopColorScheme = onColorScheme(() => { if (props.look === 'text') layout() })
  document.addEventListener('pointermove', onPointer, { passive: true })
  // Letters are drawn again once the website's own font is there.
  document.fonts?.ready.then(() => { if (mounted) layout() })
})
watch(() => ({ ...props }), layout, { flush: 'post' })
watch(reduced, update)
onBeforeUnmount(() => {
  mounted = false
  removeFrame?.()
  sizes?.disconnect()
  sight?.disconnect()
  words?.disconnect()
  stopColorScheme?.()
  document.removeEventListener('pointermove', onPointer)
  metal?.stop()
})
</script>

<template>
  <span ref="root" class="remco-liquid-metal" :class="[`is-${look}`, `is-${tone}`, { 'is-ready': ready }]" :style="style">
    <canvas ref="canvas" aria-hidden="true" />
    <span ref="content" class="remco-liquid-metal__content"><slot /></span>
  </span>
</template>

<style scoped>
.remco-liquid-metal {
  --metal: linear-gradient(115deg, #fff 10%, #8d9099 32%, #f4f5f7 46%, #5b5e67 62%, #fff 84%);

  position: relative;
  isolation: isolate;
  display: inline-flex;
  max-width: 100%;
  border-radius: var(--radius);
}

.is-gold {
  --metal: linear-gradient(115deg, #ffe7a6 10%, #a06a1c 32%, #ffeab5 46%, #6d420c 62%, #ffdf8e 84%);
}

.is-copper {
  --metal: linear-gradient(115deg, #ffd0b5 10%, #96492b 32%, #ffd9c4 46%, #5f2814 62%, #ffc5a5 84%);
}

.is-graphite {
  --metal: linear-gradient(115deg, #8b8f9a 10%, #24262b 32%, #7c808b 46%, #131417 62%, #8b8f9a 84%);
}

canvas {
  position: absolute;
  top: calc(var(--room) * -1);
  left: calc(var(--room) * -1);
  z-index: 1;
  width: calc(100% + var(--room) * 2);
  max-width: none;
  height: calc(100% + var(--room) * 2);
  opacity: 0;
  pointer-events: none;
}

.is-ready canvas {
  opacity: 1;
}

.remco-liquid-metal__content {
  position: relative;
  display: inline-flex;
  flex: auto;
  align-items: center;
  justify-content: center;
  min-width: 0;
  border-radius: inherit;
}

.is-ring .remco-liquid-metal__content {
  background: var(--remco-liquid-metal-background, light-dark(#fafaf8, #1b1b1a));
  color: var(--remco-liquid-metal-color, light-dark(#0e0e0e, #f1f2ee));
}

.is-solid .remco-liquid-metal__content {
  z-index: 2;
  color: var(--remco-liquid-metal-solid-color, #14141a);
}

.is-solid.is-graphite .remco-liquid-metal__content {
  color: var(--remco-liquid-metal-color, #f1f2ee);
}

/* Before the liquid is there, and where a browser can't draw it, the metal stands still. */
.is-ring:not(.is-ready)::after {
  position: absolute;
  inset: 0;
  z-index: 1;
  padding: var(--thickness);
  border-radius: inherit;
  background: var(--metal);
  content: "";
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  pointer-events: none;
}

.is-solid:not(.is-ready) {
  background: var(--metal);
}

.is-text .remco-liquid-metal__content {
  display: inline-block;
  background: var(--metal);
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.is-text.is-ready .remco-liquid-metal__content {
  background: none;
}

@media (forced-colors: active) {
  canvas {
    display: none;
  }

  .is-text .remco-liquid-metal__content {
    background: none !important;
    -webkit-text-fill-color: currentcolor;
  }
}
</style>
