<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import Intro from './Intro.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const intro = ref<InstanceType<typeof Intro>>()
const stage = useTemplateRef<HTMLElement>('stage')
const open = ref(false)

// Every variant is another house: the sky (top, bottom), two slopes, the ground, the cover and its text.
const HOUSES: Record<string, string[]> = {
  'A hundred winters': ['#46586b', '#a9b4bd', '#6b7f90', '#2c3e4d', '#17222c', '#10202b', '#dfe8ee'],
  'Timber, board by board': ['#6e4a2f', '#d39a5f', '#5a3a24', '#3b2415', '#1f120a', '#e2b57c', '#2a170b'],
  'Down to the fjord': ['#1f4e5f', '#7fb3ad', '#2c6470', '#17404b', '#0b2229', '#bfe0d6', '#0b2229'],
  'Stone by stone': ['#4d4f57', '#b08d79', '#5f6069', '#393b43', '#1b1c21', '#c9c6c0', '#1b1c21'],
  'Open the shutters': ['#8c3b2e', '#eba266', '#7a3529', '#4e1f1a', '#260e0c', '#b5402c', '#fff1df'],
  'Roofs that bend': ['#3d4a7a', '#d79ab0', '#4d5488', '#2b325c', '#141830', '#f0c6cf', '#1b2044'],
  'Through the porthole': ['#0f5a78', '#8fc7c0', '#1f7086', '#0d4257', '#06222e', '#f2c230', '#0a2b3a'],
  'Step inside': ['#28563f', '#c9b36a', '#2f6a4c', '#1a4030', '#0b1f17', '#e9e4d8', '#10202b'],
  'Quiet rooms up north': ['#2c2f55', '#b77f9a', '#454a7c', '#23264a', '#0f1126', '#14152b', '#f3dfe6'],
}
const house = computed(() => {
  const colours = HOUSES[props.title ?? '']
  return colours && Object.fromEntries(colours.map((colour, index) => [`--${['top', 'bottom', 'far', 'near', 'ground', 'cover', 'ink'][index]}`, colour]))
})

// A variant further down the page stays covered until you can see it.
const waiting = ref(props.title !== undefined)
let observer: IntersectionObserver | undefined
onMounted(() => {
  if (!waiting.value || !stage.value) return
  observer = new IntersectionObserver((entries) => {
    if (!entries.some(entry => entry.isIntersecting)) return
    waiting.value = false
    observer?.disconnect()
  }, { threshold: 0.7 })
  observer.observe(stage.value)
})
onBeforeUnmount(() => observer?.disconnect())

function replay(): void {
  open.value = false
  intro.value?.replay()
}

watch(() => props.settings, replay, { deep: true, flush: 'post' })
</script>

<template>
  <div class="demo">
    <div ref="stage" class="stage" :style="house" :class="{ 'is-waiting': waiting, 'is-open': open, 'is-zoom': settings?.variant === 'zoom' }">
      <div class="page">
        <div class="bar">
          <span>Halden</span>
          <span>Work, Studio, Contact</span>
        </div>
        <p class="title">{{ title ?? 'Houses for cold light' }}</p>
        <div class="bar">
          <span>Architecture</span>
          <span>Bergen, Norway</span>
        </div>
      </div>
      <!-- After v-bind, so the demo always stays inside its own box. -->
      <Intro ref="intro" v-bind="settings" contained class="cover" @done="open = true">
        <span class="logo" :class="{ 'is-big': settings?.variant === 'zoom' }">Halden</span>
      </Intro>
    </div>
    <!-- A variant card has its own. -->
    <button v-if="!title" class="replay" type="button" @click="replay">
      Replay
    </button>
  </div>
</template>

<style scoped>
.demo {
  display: grid;
  gap: 16px;
  justify-items: center;
}

.stage {
  position: relative;
  width: 100%;
  height: clamp(340px, 60vw, 440px);
  overflow: hidden;
  container-type: inline-size;
  /* Keeps the cover below the menu of the docs site. */
  isolation: isolate;
  border-radius: 12px;
}

.is-waiting :deep(.remco-intro *) {
  animation-play-state: paused !important;
}

.page {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  box-sizing: border-box;
  height: 100%;
  padding: 24px;
  color: #f4f1ea;
  background:
    linear-gradient(to top, var(--ground, #10202b) 0 24%, transparent 24.2%),
    linear-gradient(163deg, transparent 58%, var(--near, #1d3a4a) 58.2%),
    linear-gradient(197deg, transparent 50%, var(--far, #35596a) 50.2%),
    linear-gradient(var(--top, #3f6f86), var(--bottom, #d99a76) 75%);
}

.bar {
  display: flex;
  gap: 16px;
  justify-content: space-between;
  font-size: 14px;
}

.title {
  max-width: 8em;
  margin: 0;
  font-size: clamp(40px, 9vw, 76px);
  font-weight: 500;
  line-height: 0.98;
  letter-spacing: -0.04em;
}

/* Text of the page inside the letters of the logo is hard to read, so it waits. */
.is-zoom .title {
  opacity: 0;
  transform: translateY(0.2em);
}

.is-zoom.is-open .title {
  opacity: 1;
  transform: none;
  transition: opacity 0.6s, transform 0.8s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.cover {
  --remco-intro-background: var(--cover, #e9e4d8);
  --remco-intro-color: var(--ink, #10202b);
}

.logo {
  font-size: clamp(32px, 7vw, 56px);
  font-weight: 500;
  letter-spacing: -0.04em;
}

/* The page shows through it, so there has to be something to look through. */
.logo.is-big {
  font-size: clamp(72px, 24cqw, 190px);
  font-weight: 700;
}

.replay {
  padding: 10px 20px;
  font: inherit;
  font-size: 15px;
  color: inherit;
  cursor: pointer;
  background: none;
  border: 1px solid #f1f2ee4d;
  border-radius: 99px;
}

.replay:hover {
  border-color: currentcolor;
}

.replay:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 3px;
}
</style>
