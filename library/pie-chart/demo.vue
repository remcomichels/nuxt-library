<script setup lang="ts">
import { computed, ref } from 'vue'
import PieChart from './PieChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A made-up island that makes all of its own power, in GWh per season.
const seasons = {
  Winter: [9, 88, 31, 42, 18, 6, 4, 3],
  Spring: [38, 57, 30, 24, 17, 7, 4, 2],
  Summer: [74, 26, 29, 11, 16, 6, 5, 2],
}
const sources = ['Solar', 'Wind', 'Geothermal', 'Tidal', 'Hydro', 'Biogas', 'Wood', 'Waste heat']
const season = ref<keyof typeof seasons>('Summer')
const data = computed(() => sources.map((label, i) => ({ label, value: seasons[season.value][i]! })))
</script>

<template>
  <div class="island">
    <p v-if="title" class="heading">{{ title }}</p>
    <div class="seasons" role="group" aria-label="Season">
      <button v-for="(_, name) in seasons" :key="name" type="button" :aria-pressed="season === name" @click="season = name">{{ name }}</button>
    </div>
    <PieChart :data :label="`Where the power of the island comes from in ${season.toLowerCase()}, in gigawatt hours`" caption="gigawatt hours" v-bind="settings" />
  </div>
</template>

<style scoped>
.heading {
  margin: 0 0 16px;
  font-size: 18px;
  line-height: 1.3;
  text-align: center;
}

.island {
  --remco-chart-1: #c98f12;
  --remco-chart-2: #3f8fe0;
  --remco-chart-3: #e0673f;
  --remco-chart-4: #0fa38c;
  --remco-chart-5: #8d7bea;
}

.seasons {
  display: flex;
  gap: 4px;
  justify-content: center;
  margin-bottom: 24px;
}

button {
  padding: 7px 14px;
  border: 0;
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 14px;
  line-height: 1.4;
  cursor: pointer;
  opacity: 0.66;
  transition: opacity 0.2s ease, background 0.2s ease;
}

button:hover,
button[aria-pressed='true'] {
  opacity: 1;
}

button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 12%, transparent);
}
</style>
