<script setup lang="ts">
import { ref } from 'vue'
import ClipReveal from './ClipReveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()

type Reveal = InstanceType<typeof ClipReveal>
const sunset = ref<Reveal>()
const arches = ref<Reveal>()
const circles = ref<Reveal>()

function replay(): void {
  for (const reveal of [sunset, arches, circles]) reveal.value?.play()
}
</script>

<template>
  <div class="demo">
    <ClipReveal ref="sunset" class="wide" v-bind="settings">
      <svg viewBox="0 0 700 440" preserveAspectRatio="xMidYMid slice" role="img" aria-label="An orange sun setting behind dark hills">
        <rect width="700" height="440" fill="#f0d9b5" />
        <rect width="700" height="150" fill="#efc48f" />
        <circle cx="452" cy="214" r="118" fill="#f2542d" />
        <path d="M0 262 C120 190 220 214 330 268 S560 330 700 232 V440 H0Z" fill="#b8473a" />
        <path d="M0 326 C150 262 260 300 390 332 S600 340 700 300 V440 H0Z" fill="#5c2c3d" />
        <path d="M0 392 C180 340 300 372 440 384 S620 372 700 356 V440 H0Z" fill="#1f1a2b" />
      </svg>
    </ClipReveal>

    <ClipReveal ref="arches" class="tall" direction="right" v-bind="settings">
      <svg viewBox="0 0 340 420" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Arches inside each other">
        <rect width="340" height="420" fill="#274c5e" />
        <path d="M30 420 V200 a140 140 0 0 1 280 0 V420Z" fill="#7fa8a3" />
        <path d="M66 420 V204 a104 104 0 0 1 208 0 V420Z" fill="#f0d9b5" />
        <path d="M102 420 V208 a68 68 0 0 1 136 0 V420Z" fill="#f2542d" />
        <path d="M136 420 V212 a34 34 0 0 1 68 0 V420Z" fill="#1f1a2b" />
      </svg>
    </ClipReveal>

    <ClipReveal ref="circles" class="tall" direction="down" :delay="0.15" v-bind="settings">
      <svg viewBox="0 0 340 420" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Half circles stacked on top of each other">
        <rect width="340" height="420" fill="#e9b44c" />
        <path d="M50 150 a120 120 0 0 1 240 0Z" fill="#1f1a2b" />
        <path d="M50 270 a120 120 0 0 1 240 0Z" fill="#f2542d" />
        <path d="M50 390 a120 120 0 0 1 240 0Z" fill="#f0d9b5" />
      </svg>
    </ClipReveal>

    <button type="button" @click="replay">Play again</button>
  </div>
</template>

<style scoped>
.demo {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: clamp(10px, 2vw, 16px);
  max-width: 700px;
  margin: 0 auto;
}

.wide {
  grid-column: 1 / -1;
  aspect-ratio: 700 / 440;
}

.tall {
  aspect-ratio: 340 / 420;
}

svg {
  display: block;
  width: 100%;
  height: 100%;
}

button {
  grid-column: 1 / -1;
  justify-self: center;
  margin-top: 8px;
  padding: 10px 18px;
  border: 1px solid rgb(241 242 238 / 0.3);
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

button:hover {
  border-color: currentcolor;
}

button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 3px;
}
</style>
