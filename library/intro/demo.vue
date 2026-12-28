<script setup lang="ts">
import { ref, watch } from 'vue'
import Intro from './Intro.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const intro = ref<InstanceType<typeof Intro>>()
const open = ref(false)

function replay(): void {
  open.value = false
  intro.value?.replay()
}

watch(() => props.settings, replay, { deep: true, flush: 'post' })
</script>

<template>
  <div class="demo">
    <div class="stage" :class="{ 'is-open': open }">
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
        <span class="logo">Halden</span>
      </Intro>
    </div>
    <button class="replay" type="button" @click="replay">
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
  border-radius: 12px;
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
    linear-gradient(to top, #10202b 0 24%, transparent 24.2%),
    linear-gradient(163deg, transparent 58%, #1d3a4a 58.2%),
    linear-gradient(197deg, transparent 50%, #35596a 50.2%),
    linear-gradient(#3f6f86, #d99a76 75%);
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

.cover {
  --remco-intro-background: #e9e4d8;
  --remco-intro-color: #10202b;
}

.logo {
  font-size: clamp(32px, 7vw, 56px);
  font-weight: 500;
  letter-spacing: -0.04em;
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
