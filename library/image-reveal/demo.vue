<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { whenReached } from '../_shared/whenReached'
import ImageReveal from './ImageReveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant. */
  title?: string
}>()

// Three drawn landscapes, so the demo needs no image files.
const scenes = [
  { name: 'Dusk', alt: 'Dark mountains under an orange evening sky', sky: ['#2b1b4d', '#d9576b', '#ffc27a'], sun: '#fff0c9', x: 760, y: 430, hills: ['#a8466a', '#6b2f5e', '#3a1d45', '#170f26'] },
  { name: 'Noon', alt: 'Green mountains under a pale blue sky', sky: ['#3f8fb5', '#a5d3d4', '#f3ecd2'], sun: '#ffffff', x: 380, y: 210, hills: ['#7fb0a6', '#4b8a7d', '#24594f', '#0e2f2c'] },
  { name: 'Night', alt: 'Blue mountains under a bright moon', sky: ['#050a1c', '#12264f', '#3f6796'], sun: '#e8f0ff', x: 860, y: 190, hills: ['#2f5180', '#1d3760', '#102140', '#060d1e'] },
]

function ridge(base: number, height: number, seed: number): string {
  let path = 'M0 800'
  for (let x = 0; x <= 1200; x += 12) {
    const wave = Math.sin(x / 170 + seed) + Math.sin(x / 67 + seed * 2.3) * 0.45 + Math.sin(x / 23 + seed * 5) * 0.12
    path += `L${x} ${(base - wave * height).toFixed(1)}`
  }
  return `${path}L1200 800Z`
}

function draw({ sky, sun, x, y, hills }: typeof scenes[number]): string {
  const stops = sky.map((color, index) => `<stop offset="${index * 0.4}" stop-color="${color}"/>`).join('')
  const ridges = hills.map((color, index) => `<path fill="${color}" d="${ridge(450 + index * 95, 62 - index * 6, index * 1.9 + x)}"/>`).join('')
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800"><defs><linearGradient id="s" x2="0" y2="1">${stops}</linearGradient></defs><rect width="1200" height="800" fill="url(#s)"/><circle cx="${x}" cy="${y}" r="62" fill="${sun}"/>${ridges}</svg>`)}`
}

const images = scenes.map(scene => ({ name: scene.name, alt: scene.alt, src: draw(scene) }))
// The variants don't all show the same image.
const FIRST: Record<string, number> = { develop: 0, negative: 2, color: 0, light: 2 }
const index = ref(props.title ? FIRST[String(props.settings?.effect)] ?? 1 : 0)
const image = computed(() => images[index.value]!)

// A variant puts its image on the page once it is in view, or you would miss the reveal.
const seen = ref(!props.title)
const root = ref<HTMLElement>()
let stopWaiting: (() => void) | undefined
onMounted(() => {
  if (props.title && root.value) stopWaiting = whenReached(root.value, 85, () => { seen.value = true })
})
onBeforeUnmount(() => stopWaiting?.())
</script>

<template>
  <div ref="root" class="demo">
    <p v-if="title" class="heading">{{ title }}</p>
    <ImageReveal v-if="seen" v-bind="settings" class="demo__frame">
      <img :src="image.src" :alt="image.alt" width="1200" height="800">
    </ImageReveal>
    <div v-else class="demo__room" />
    <div class="demo__bar">
      <span>{{ image.name }}</span>
      <button type="button" @click="index = (index + 1) % images.length">
        Next image
      </button>
    </div>
  </div>
</template>

<style scoped>
.heading {
  margin: 0 0 16px;
  font-size: 18px;
  line-height: 1.3;
}

.demo__frame {
  border-radius: 12px;
}

.demo__room {
  aspect-ratio: 1200 / 800;
}

.demo__frame img {
  width: 100%;
  height: auto;
}

.demo__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
  font-size: 15px;
}

.demo button {
  padding: 10px 18px;
  border: 1px solid rgb(241 242 238 / 0.25);
  border-radius: 999px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.demo button:hover {
  background: #f1f2ee;
  color: #0e0e0e;
}

.demo button:focus-visible {
  outline: 2px solid #f1f2ee;
  outline-offset: 3px;
}
</style>
