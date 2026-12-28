<script setup lang="ts">
import { computed, ref } from 'vue'
import ClipReveal from './ClipReveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant. It shows one picture. */
  title?: string
}>()

// The same hills at another moment of the day for every shape: sky, haze, sun, far, middle and near hills.
const HOURS: Record<string, { colors: string[], sun: [number, number, number] }> = {
  side: { colors: ['#f0d9b5', '#efc48f', '#f2542d', '#b8473a', '#5c2c3d', '#1f1a2b'], sun: [452, 214, 118] },
  circle: { colors: ['#8fc9d6', '#b9dfdf', '#fff6d6', '#5f9f8f', '#2f6f66', '#123c3f'], sun: [350, 130, 66] },
  curtain: { colors: ['#f7d9d0', '#f9e8d2', '#ffb35c', '#d98a8f', '#8a5a83', '#3a2b52'], sun: [350, 236, 96] },
  window: { colors: ['#3d2a5c', '#6e3a6b', '#ff8a5c', '#a23e62', '#5a2450', '#1d1030'], sun: [520, 236, 84] },
  slant: { colors: ['#6f8390', '#8fa3ab', '#d9e2e2', '#4f6a75', '#2d4552', '#14242e'], sun: [210, 120, 54] },
  blinds: { colors: ['#0d1638', '#16245a', '#eef3ff', '#28407f', '#172a5c', '#080e26'], sun: [500, 120, 58] },
}
const hour = computed(() => HOURS[props.title ? String(props.settings?.shape ?? 'side') : 'side'] ?? HOURS.side!)

type Reveal = InstanceType<typeof ClipReveal>
const sunset = ref<Reveal>()
const arches = ref<Reveal>()
const circles = ref<Reveal>()

function replay(): void {
  for (const reveal of [sunset, arches, circles]) reveal.value?.play()
}
</script>

<template>
  <div class="demo" :class="{ 'is-single': title }">
    <p v-if="title" class="heading">{{ title }}</p>
    <ClipReveal ref="sunset" class="wide" v-bind="settings">
      <svg viewBox="0 0 700 440" preserveAspectRatio="xMidYMid slice" role="img" :aria-label="title ? `${title}: hills behind each other` : 'An orange sun setting behind dark hills'">
        <rect width="700" height="440" :fill="hour.colors[0]" />
        <rect width="700" height="150" :fill="hour.colors[1]" />
        <circle :cx="hour.sun[0]" :cy="hour.sun[1]" :r="hour.sun[2]" :fill="hour.colors[2]" />
        <path d="M0 262 C120 190 220 214 330 268 S560 330 700 232 V440 H0Z" :fill="hour.colors[3]" />
        <path d="M0 326 C150 262 260 300 390 332 S600 340 700 300 V440 H0Z" :fill="hour.colors[4]" />
        <path d="M0 392 C180 340 300 372 440 384 S620 372 700 356 V440 H0Z" :fill="hour.colors[5]" />
      </svg>
    </ClipReveal>

    <ClipReveal v-if="!title" ref="arches" class="tall" direction="right" v-bind="settings">
      <svg viewBox="0 0 340 420" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Arches inside each other">
        <rect width="340" height="420" fill="#274c5e" />
        <path d="M30 420 V200 a140 140 0 0 1 280 0 V420Z" fill="#7fa8a3" />
        <path d="M66 420 V204 a104 104 0 0 1 208 0 V420Z" fill="#f0d9b5" />
        <path d="M102 420 V208 a68 68 0 0 1 136 0 V420Z" fill="#f2542d" />
        <path d="M136 420 V212 a34 34 0 0 1 68 0 V420Z" fill="#1f1a2b" />
      </svg>
    </ClipReveal>

    <ClipReveal v-if="!title" ref="circles" class="tall" direction="down" :delay="0.15" v-bind="settings">
      <svg viewBox="0 0 340 420" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Half circles stacked on top of each other">
        <rect width="340" height="420" fill="#e9b44c" />
        <path d="M50 150 a120 120 0 0 1 240 0Z" fill="#1f1a2b" />
        <path d="M50 270 a120 120 0 0 1 240 0Z" fill="#f2542d" />
        <path d="M50 390 a120 120 0 0 1 240 0Z" fill="#f0d9b5" />
      </svg>
    </ClipReveal>

    <button v-if="!title" type="button" @click="replay">Play again</button>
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

.is-single {
  max-width: none;
}

.heading {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 18px;
  line-height: 1.3;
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
  border: 1px solid light-dark(rgb(14 14 14 / 0.3), rgb(241 242 238 / 0.3));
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
