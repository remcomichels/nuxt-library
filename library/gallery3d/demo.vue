<script setup lang="ts">
import { ref } from 'vue'
import Gallery3d from './Gallery3d.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const gallery = ref<InstanceType<typeof Gallery3d>>()
const front = ref(0)

const prints = [
  { title: 'Low sun', detail: 'Screenprint, 3 colours', paper: '#f3dcc0' },
  { title: 'Night ferry', detail: 'Linocut, 2 colours', paper: '#14264a' },
  { title: 'Four doors', detail: 'Risograph, 4 colours', paper: '#ece5d6' },
  { title: 'Radio silence', detail: 'Etching on cotton', paper: '#d8442b' },
  { title: 'Greenhouse', detail: 'Screenprint, 4 colours', paper: '#0f3d31' },
  { title: 'Loud and clear', detail: 'Letterpress, 1 colour', paper: '#f2c230' },
  { title: 'Paper weather', detail: 'Risograph, 3 colours', paper: '#b9cfe0' },
  { title: 'Long orbit', detail: 'Lithograph, 3 colours', paper: '#2b2350' },
]

// Dots that shrink away from one corner, like a coarse newspaper print.
const dots = Array.from({ length: 130 }, (_, index) => {
  const column = index % 10
  const row = Math.floor(index / 10)
  return { x: 20 + column * 40, y: 10 + row * 40, r: Math.max(2, 23 - Math.hypot(column - 2, row - 9) * 2.3) }
})
const leaves = [[200, 500, 0], [200, 420, 1], [200, 340, 2], [200, 260, 3], [200, 190, 4]]
</script>

<template>
  <div class="demo">
    <p v-if="title" class="heading">{{ title }}</p>
    <Gallery3d ref="gallery" v-bind="settings" aria-label="Prints" @change="front = $event">
      <figure v-for="(print, index) in prints" :key="print.title" class="print">
        <svg class="art" viewBox="0 0 400 500" role="img" :aria-label="`Print: ${print.title}`">
          <rect width="400" height="500" :fill="print.paper" />

          <g v-if="index === 0">
            <circle cx="200" cy="215" r="138" fill="#e4502e" />
            <rect v-for="line in 7" :key="line" y="0" x="40" width="320" :height="line * 2.6" :transform="`translate(0 ${186 + line * 21})`" fill="#f3dcc0" />
            <path d="M0 402 C90 372 160 420 250 396 S360 380 400 392 V500 H0Z" fill="#23304f" />
            <path d="M0 448 C110 424 210 466 400 436 V500 H0Z" fill="#e4502e" />
          </g>

          <g v-else-if="index === 1">
            <circle cx="296" cy="104" r="44" fill="#f4ead2" />
            <circle cx="314" cy="92" r="40" fill="#14264a" />
            <path d="M70 262 H330 L300 306 H104Z M128 226 H262 V256 H128Z M160 196 H226 V220 H160Z M236 170 H252 V220 H236Z" fill="#f4ead2" />
            <path v-for="wave in 8" :key="wave" :d="`M-60 ${310 + wave * 22} q25 -${20 - wave} 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0`" fill="none" stroke="#f4ead2" :stroke-width="9 - wave" :transform="`translate(${wave % 2 * 25} 0)`" />
          </g>

          <g v-else-if="index === 2">
            <g v-for="(door, i) in [['#1f4e8c', '#f0a63a'], ['#e0563b', '#1f4e8c'], ['#f0a63a', '#e0563b'], ['#24322b', '#ece5d6']]" :key="i" :transform="`translate(${30 + i % 2 * 175} ${30 + Math.floor(i / 2) * 225})`">
              <path d="M0 215 V82 A82 82 0 0 1 165 82 V215Z" :fill="door[0]" />
              <path d="M28 215 V84 A54 54 0 0 1 137 84 V215Z" :fill="door[1]" />
              <path d="M56 215 V86 A26 26 0 0 1 109 86 V215Z" :fill="door[0]" />
            </g>
          </g>

          <g v-else-if="index === 3" fill="none" stroke="#fbe9d7" stroke-width="5">
            <circle v-for="ring in 17" :key="ring" cx="150" cy="190" :r="ring * 17 - 8" />
            <circle v-for="ring in 17" :key="`b${ring}`" cx="250" cy="310" :r="ring * 17 - 8" />
          </g>

          <g v-else-if="index === 4">
            <circle cx="200" cy="240" r="170" fill="#f0b7a4" />
            <path d="M196 500 V120 H204 V500Z" fill="#0f3d31" />
            <g v-for="[x, y, i] in leaves" :key="i" :transform="`translate(${x} ${y}) scale(${1 - i! * 0.13})`">
              <path d="M0 0 C40 -110 130 -120 176 -96 C150 -30 80 10 0 0Z" :fill="i! % 2 ? '#e8e2c9' : '#2f8f63'" />
              <path d="M0 0 C-40 -110 -130 -120 -176 -96 C-150 -30 -80 10 0 0Z" :fill="i! % 2 ? '#2f8f63' : '#0a2a22'" />
            </g>
          </g>

          <g v-else-if="index === 5" fill="#171410">
            <circle v-for="(dot, i) in dots" :key="i" :cx="dot.x" :cy="dot.y" :r="dot.r" />
          </g>

          <g v-else-if="index === 6">
            <path d="M0 0 H400 L0 260Z" fill="#f7f4ec" />
            <path d="M400 0 V330 L120 182Z" fill="#7d9fba" />
            <path d="M0 260 L120 182 L400 330 L230 500 H0Z" fill="#f7f4ec" />
            <path d="M0 260 L230 500 H0Z" fill="#e8674a" />
            <path d="M120 182 L400 330 L230 500Z" fill="#dfe6ea" />
          </g>

          <g v-else>
            <ellipse v-for="ring in 12" :key="ring" cx="200" cy="250" rx="176" ry="62" fill="none" :stroke="ring % 3 ? '#cfc7ff' : '#ff7a4d'" stroke-width="2.5" :transform="`rotate(${ring * 15} 200 250)`" />
            <circle cx="200" cy="250" r="46" fill="#ff7a4d" />
            <circle cx="322" cy="128" r="13" fill="#f4f1ff" />
          </g>
        </svg>
        <figcaption class="caption">
          <a class="title" href="#" @click.prevent>{{ print.title }}</a>
          <span class="detail">{{ print.detail }}</span>
        </figcaption>
      </figure>
    </Gallery3d>

    <div class="controls">
      <button type="button" aria-label="Previous print" @click="gallery?.previous()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m6-6-6 6 6 6" /></svg>
      </button>
      <span class="count">{{ front + 1 }} / {{ prints.length }}</span>
      <button type="button" aria-label="Next print" @click="gallery?.next()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6" /></svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.heading {
  margin: 0 0 16px;
  font-size: 18px;
  line-height: 1.3;
  text-align: center;
}

.demo {
  color: light-dark(#0e0e0e, #f1f2ee);
}

.art {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 3px;
}

.caption {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 16px;
  padding-top: 14px;
  font-size: 15px;
  line-height: 1.5;
}

.title {
  color: inherit;
  font-weight: 500;
  text-decoration: none;
  text-underline-offset: 0.25em;
}

.title:hover {
  text-decoration: underline;
}

.title:focus-visible,
.controls button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 4px;
}

.detail {
  opacity: 0.65;
}

.controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 20px;
}

.controls button {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  padding: 0;
  border: 1px solid light-dark(rgb(14 14 14 / 25%), rgb(241 242 238 / 25%));
  border-radius: 50%;
  background: none;
  color: inherit;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.controls button:hover {
  background: light-dark(#0e0e0e, #f1f2ee);
  color: light-dark(#f1f2ee, #0e0e0e);
}

.controls svg {
  width: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
}

.count {
  min-width: 4em;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
</style>
