<script lang="ts">
/** Grains along each side of the tile. Large enough that nobody sees it repeat. */
const GRAINS = 256

/** One tile for each kind of grain, drawn once and used by every Grain on the page. */
const tiles = new Map<boolean, Promise<string | undefined>>()

/** Draws a tile of random grains and returns its URL. Undefined if the browser can't draw. */
function getTile(monochrome: boolean): Promise<string | undefined> {
  const tile = tiles.get(monochrome) ?? new Promise<string | undefined>((resolve) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = GRAINS
    const context = canvas.getContext('2d')
    if (!context) return resolve(undefined)

    const red = makeNoise()
    const green = monochrome ? red : makeNoise()
    const blue = monochrome ? red : makeNoise()
    const image = context.createImageData(GRAINS, GRAINS)
    for (let i = 0; i < red.length; i++) {
      // Light and dark grains on a transparent tile, so it shows on any colour
      // without a blend mode and keeps the picture as bright as it was.
      const strength = Math.max(Math.abs(red[i]!), Math.abs(green[i]!), Math.abs(blue[i]!)) || 1
      const channel = (value: number) => 127.5 + 127.5 * value / strength
      image.data.set([channel(red[i]!), channel(green[i]!), channel(blue[i]!), strength * 400], i * 4)
    }
    context.putImageData(image, 0, 0)
    canvas.toBlob(blob => resolve(blob ? URL.createObjectURL(blob) : undefined))
  })
  tiles.set(monochrome, tile)
  return tile
}

/** Random values around 0. */
function makeNoise(): Float32Array {
  const random = Float32Array.from({ length: GRAINS * GRAINS }, () => Math.random() - 0.5)
  const at = (x: number, y: number) => random[(y & (GRAINS - 1)) * GRAINS + (x & (GRAINS - 1))]!
  // With part of its neighbours taken away a grain can't form clouds, and clouds
  // are what gives a repeating tile away. The edges use the opposite side.
  return random.map((value, i) => {
    const x = i % GRAINS
    const y = Math.floor(i / GRAINS)
    return value - (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) / 8
  })
}
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  /** Strength of the grain, from 0 to 1. */
  opacity?: number
  /** Size of one grain in px, rounded to whole pixels of the screen. */
  size?: number
  /** How many times per second the grain changes. 0 keeps it still, like print. */
  fps?: number
  /** Black and white grain. Turn off for coloured grain. */
  monochrome?: boolean
  /** How the grain mixes with what is below it. */
  blendMode?: 'normal' | 'overlay' | 'soft-light'
  /** Cover the whole screen instead of only the content. */
  cover?: boolean
}>(), {
  opacity: 0.2,
  size: 1,
  fps: 0,
  monochrome: true,
  blendMode: 'normal',
  cover: false,
})

/** The number of steps in the animation below. */
const STEPS = 10

const tile = ref<string>()
const pixelRatio = ref(1)

// Whole screen pixels keep every grain sharp and equally large.
const tileSize = computed(() => {
  const pixels = Math.max(1, Math.round(props.size * pixelRatio.value))
  return `${GRAINS * pixels / pixelRatio.value}px`
})

// Zooming and moving to another screen change the ratio, and both resize the page.
const updateRatio = () => { pixelRatio.value = window.devicePixelRatio || 1 }

onMounted(() => {
  updateRatio()
  window.addEventListener('resize', updateRatio)
  watch(() => props.monochrome, async (monochrome) => {
    const url = await getTile(monochrome)
    if (monochrome === props.monochrome) tile.value = url
  }, { immediate: true })
})
onBeforeUnmount(() => window.removeEventListener('resize', updateRatio))
</script>

<template>
  <div class="remco-grain" :class="{ 'is-cover': cover }">
    <slot />
    <!-- Fades in when the tile is ready, so the grain never pops up. -->
    <div class="remco-grain__layer" :style="{ opacity: tile ? opacity : 0, mixBlendMode: blendMode }" aria-hidden="true">
      <div
        class="remco-grain__noise"
        :class="{ 'is-moving': tile && fps > 0 }"
        :style="{ backgroundImage: tile && `url(${tile})`, animationDuration: fps > 0 ? `${STEPS / fps}s` : undefined }"
      />
    </div>
  </div>
</template>

<style scoped>
.remco-grain {
  position: relative;
  /* Keeps the blend mode and the z-index of the grain inside this element. */
  isolation: isolate;
}

.remco-grain.is-cover {
  position: static;
  isolation: auto;
}

.remco-grain__layer {
  position: absolute;
  inset: 0;
  z-index: var(--remco-grain-z-index, 1);
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
  transition: opacity 0.6s;
  /* The browser drops the layer and pauses its animation off-screen. */
  content-visibility: auto;
}

.is-cover > .remco-grain__layer {
  position: fixed;
  z-index: var(--remco-grain-z-index, 9998);
  border-radius: 0;
}

/* Half a tile larger than the layer, so there is room to move. */
.remco-grain__noise {
  --tile: v-bind(tileSize);
  position: absolute;
  inset: 0 calc(var(--tile) / -2) calc(var(--tile) / -2) 0;
  background-size: var(--tile);
  image-rendering: pixelated;
}

/* The tile is painted once. After that it only jumps to another place, which
   the browser does without a script and without painting again. */
.remco-grain__noise.is-moving {
  animation: remco-grain step-end infinite;
  will-change: transform;
}

@keyframes remco-grain {
  0% { transform: translate(0, 0); }
  10% { transform: translate(calc(var(--tile) * -0.375), calc(var(--tile) * -0.25)); }
  20% { transform: translate(calc(var(--tile) * -0.125), calc(var(--tile) * -0.5)); }
  30% { transform: translate(calc(var(--tile) * -0.5), calc(var(--tile) * -0.125)); }
  40% { transform: translate(calc(var(--tile) * -0.25), calc(var(--tile) * -0.375)); }
  50% { transform: translate(calc(var(--tile) * -0.0625), calc(var(--tile) * -0.1875)); }
  60% { transform: translate(calc(var(--tile) * -0.4375), calc(var(--tile) * -0.4375)); }
  70% { transform: translate(calc(var(--tile) * -0.1875), 0); }
  80% { transform: translate(calc(var(--tile) * -0.3125), calc(var(--tile) * -0.5)); }
  90% { transform: translate(0, calc(var(--tile) * -0.3125)); }
}

@media (prefers-reduced-motion: reduce) {
  .remco-grain__noise.is-moving {
    animation: none;
    will-change: auto;
  }
}

@media print, (forced-colors: active) {
  .remco-grain__layer {
    display: none;
  }
}
</style>
