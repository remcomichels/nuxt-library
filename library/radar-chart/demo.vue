<script setup lang="ts">
import { computed, ref } from 'vue'
import RadarChart from './RadarChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const tastes = ['Sweetness', 'Acidity', 'Fruit', 'Floral', 'Body', 'Roast', 'Aftertaste']
const house = [58, 42, 34, 26, 66, 60, 52]
const roasts = [
  { name: 'Lantern Hill', scores: [74, 88, 92, 70, 34, 22, 63] },
  { name: 'Old Harbour', scores: [46, 24, 18, 12, 92, 88, 80] },
  { name: 'Quiet Valley', scores: [90, 50, 56, 82, 52, 36, 72] },
]
const chosen = ref(0)
const data = computed(() => tastes.map((taste, i) => ({ taste, roast: roasts[chosen.value]!.scores[i]!, house: house[i]! })))
const series = computed(() => [{ key: 'roast', label: roasts[chosen.value]!.name }, { key: 'house', label: 'House blend' }])
</script>

<template>
  <div class="tasting">
    <p v-if="title" class="heading">{{ title }}</p>
    <div class="choices" role="group" aria-label="Choose a roast">
      <button v-for="(roast, i) in roasts" :key="roast.name" type="button" :aria-pressed="chosen === i" @click="chosen = i">{{ roast.name }}</button>
    </div>
    <RadarChart :data :series x="taste" :max="100" label="Taste scores out of 100 for the chosen coffee and the house blend" v-bind="settings" />
  </div>
</template>

<style scoped>
.heading {
  margin: 0 0 16px;
  font-size: 18px;
  line-height: 1.3;
}

.tasting {
  --remco-chart-1: #d9822b;
  --remco-chart-2: #8a74e8;
  --remco-chart-surface: light-dark(#f1f2ee, #0e0e0e);
}

.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 20px;
}

button {
  padding: 7px 14px;
  border: 1px solid rgb(255 255 255 / 0.16);
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
}

button[aria-pressed="true"] {
  background: light-dark(#0e0e0e, #f1f2ee);
  color: light-dark(#f1f2ee, #0e0e0e);
}

button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 3px;
}
</style>
