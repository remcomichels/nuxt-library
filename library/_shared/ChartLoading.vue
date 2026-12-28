<script setup lang="ts">
import { computed } from 'vue'
import { linePath } from './chart'

// Takes the place of the marks while a chart waits for its data: a grey shape
// that breathes. Goes inside a chart's <svg>.
const props = withDefaults(defineProps<{ width: number, height: number, kind?: 'line' | 'bars' | 'dots' | 'circle' }>(), { kind: 'line' })

const HEIGHTS = [0.42, 0.55, 0.38, 0.62, 0.5, 0.74, 0.58, 0.83, 0.68, 0.9]
const bottom = computed(() => props.height - 34)
const step = computed(() => props.width / HEIGHTS.length)
const line = computed(() => linePath(HEIGHTS.map((part, i) => ({ x: i * props.width / (HEIGHTS.length - 1), y: bottom.value - part * (bottom.value - 20) }))))
const radius = computed(() => Math.max(10, Math.min(props.width, props.height) * 0.36))
</script>

<template>
  <g class="loading">
    <template v-if="kind === 'circle'">
      <circle class="ring" :cx="width / 2" :cy="height / 2" :r="radius" :stroke-width="radius * 0.32" />
    </template>
    <template v-else>
      <line v-for="part in 5" :key="part" class="grid" x1="0" :x2="width" :y1="10 + (part - 1) * (bottom - 10) / 4" :y2="10 + (part - 1) * (bottom - 10) / 4" />
      <template v-if="kind === 'bars'">
        <rect
          v-for="(part, i) in HEIGHTS" :key="i" class="bar" rx="4" :style="{ animationDelay: `${i * 0.09}s` }"
          :x="(i + 0.25) * step" :y="bottom - part * (bottom - 20)" :width="step / 2" :height="part * (bottom - 20)"
        />
      </template>
      <template v-else-if="kind === 'dots'">
        <circle
          v-for="i in 18" :key="i" class="bar" :r="5 + i * 7 % 9" :style="{ animationDelay: `${i * 0.07}s` }"
          :cx="(i - 0.5) * width / 18" :cy="bottom - (0.15 + 0.6 * (i / 18) + (i * 37 % 10 - 5) * 0.03) * (bottom - 20)"
        />
      </template>
      <template v-else>
        <path class="line" :d="line" />
        <path class="light" :d="line" pathLength="1" />
      </template>
    </template>
  </g>
</template>

<style scoped>
.grid {
  stroke: currentcolor;
  stroke-opacity: 0.14;
}

.bar {
  fill: currentcolor;
  opacity: 0.12;
  animation: breathe 1.6s ease-in-out infinite;
}

.line,
.light,
.ring {
  fill: none;
  stroke: currentcolor;
  stroke-linecap: round;
}

.line,
.light {
  stroke-width: 2;
}

.line {
  opacity: 0.16;
}

.light {
  opacity: 0.6;
  stroke-dasharray: 0.16 1.04;
  animation: travel 1.9s cubic-bezier(0.5, 0, 0.4, 1) infinite;
}

.ring {
  opacity: 0.12;
  animation: breathe 1.6s ease-in-out infinite;
}

@keyframes breathe {
  50% { opacity: 0.26; }
}

@keyframes travel {
  from { stroke-dashoffset: 0.17; }
  to { stroke-dashoffset: -1.02; }
}

@media (prefers-reduced-motion: reduce) {
  .bar,
  .ring,
  .light {
    animation: none;
  }

  .light {
    display: none;
  }
}
</style>
