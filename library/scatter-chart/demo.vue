<script setup lang="ts">
import { computed, ref } from 'vue'
import ScatterChart from './ScatterChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const months = ['March', 'June', 'August'] as const
const month = ref(2)

// Made-up lakes: name, kind, depth, then the warmth and the swimmers per month.
const lakes: Array<[string, string, number, number[], number[]]> = [
  ['Isvann', 'Glacier', 47, [2.1, 5.2, 8.4], [16, 30, 95]], ['Blåøye', 'Glacier', 38, [2.4, 6.8, 10.9], [24, 55, 210]],
  ['Fonn', 'Glacier', 33, [1.8, 5.9, 9.1], [8, 18, 60]], ['Skarv', 'Glacier', 42, [2.6, 7.4, 11.8], [12, 26, 120]],
  ['Nålevatn', 'Glacier', 26, [2.2, 8.1, 12.2], [20, 40, 150]], ['Hvitlo', 'Glacier', 19, [2.9, 8.8, 13.6], [12, 22, 88]],
  ['Tindra', 'Glacier', 29, [3.1, 9.6, 14.1], [32, 70, 260]],
  ['Mosetjern', 'Forest', 6, [5.8, 17.9, 23.1], [48, 240, 620]], ['Ravnsø', 'Forest', 11, [4.9, 16.1, 21.6], [40, 160, 410]],
  ['Lindell', 'Forest', 4, [6.4, 19.2, 24.3], [60, 130, 300]], ['Bregna', 'Forest', 9, [5.1, 15.2, 20.4], [16, 60, 170]],
  ['Orrevik', 'Forest', 15, [4.6, 14.8, 20.1], [36, 110, 340]], ['Dyster', 'Forest', 18, [4.1, 12.7, 17.6], [8, 20, 70]],
  ['Fernmere', 'Forest', 8, [5.5, 17.2, 22.7], [28, 95, 220]], ['Elgsund', 'Forest', 13, [4.4, 14.1, 18.8], [20, 45, 130]],
  ['Sølva', 'Forest', 22, [4.2, 12.9, 18.3], [24, 85, 290]],
  ['Kobber', 'Quarry', 24, [4.8, 13.8, 19.9], [72, 190, 480]], ['Skifer', 'Quarry', 31, [4.3, 11.9, 17.1], [36, 120, 360]],
  ['Old Marl', 'Quarry', 17, [5.4, 16.6, 22.4], [80, 260, 700]], ['Granitt', 'Quarry', 36, [3.9, 10.4, 15.7], [16, 48, 160]],
  ['Hammer', 'Quarry', 28, [4.5, 12.6, 18.2], [24, 58, 190]], ['Deep Nine', 'Quarry', 44, [3.6, 9.2, 13.4], [44, 90, 240]],
]
const data = computed(() => lakes.map(([name, kind, depth, warmth, swimmers]) => ({ name, kind, depth, warmth: warmth[month.value]!, swimmers: swimmers[month.value]! })))
const units: Record<string, string> = { depth: ' m', warmth: '°' }
const format = (value: number, key: string) => `${value.toLocaleString('en-US')}${units[key] ?? ''}`
</script>

<template>
  <div class="lakes">
    <p v-if="title" class="heading">{{ title }}</p>
    <div class="months" role="group" aria-label="Month">
      <button v-for="(name, i) in months" :key="name" type="button" :aria-pressed="month === i" @click="month = i">{{ name }}</button>
    </div>
    <ScatterChart
      :data x="depth" y="warmth" size="swimmers" group="kind" name="name" x-label="Deepest point" y-label="Water temperature" size-label="Swimmers a day"
      :size-max="700" :y-range="[0, 25]" :labels="['Isvann', 'Old Marl', 'Deep Nine', 'Lindell', 'Tindra', 'Dyster']" trend :format
      label="Depth, water temperature and number of swimmers of 22 lakes: the deeper the lake, the colder the water" v-bind="settings"
    />
  </div>
</template>

<style scoped>
.heading {
  margin: 0 0 16px;
  font-size: 18px;
  line-height: 1.3;
}

.lakes {
  --remco-chart-1: #4c9be8;
  --remco-chart-2: #c49122;
  --remco-chart-3: #d95f8a;

  display: grid;
  gap: 20px;
}

.months {
  display: flex;
  gap: 4px;
}

.months button {
  min-height: 36px;
  margin: 0;
  padding: 0 14px;
  border: 0;
  border-radius: 18px;
  background: none;
  color: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  font-family: inherit;
  cursor: pointer;
  opacity: 0.7;
  transition: background-color 0.2s ease, opacity 0.2s ease;
}

.months button:hover,
.months button[aria-pressed="true"] {
  opacity: 1;
}

.months button[aria-pressed="true"] {
  background: color-mix(in srgb, currentcolor 14%, transparent);
}

.months button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
