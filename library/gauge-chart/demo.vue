<script setup lang="ts">
import { ref } from 'vue'
import GaugeChart from './GaugeChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const moments = [{ name: '06:00', wind: 9 }, { name: '14:00', wind: 23 }, { name: '22:00', wind: 41 }]
const now = ref(1)
const zones = [
  { to: 14, label: 'Calm', color: '#2a9fd0' },
  { to: 30, label: 'Fresh', color: '#c98f12' },
  { to: 50, label: 'Storm', color: '#e04a4f' },
]
</script>

<template>
  <div class="demo">
    <GaugeChart
      :value="moments[now]!.wind" :max="50" :zones :target="34" target-label="Ferry stops" :label="`Wind at ${title ?? 'Skarholm pier'}`"
      :caption="title ?? 'Skarholm pier'" :format="value => `${value} kn`" v-bind="settings"
    />
    <div class="moments" role="group" aria-label="Time of day">
      <button v-for="(moment, i) in moments" :key="moment.name" type="button" :aria-pressed="now === i" @click="now = i">{{ moment.name }}</button>
    </div>
  </div>
</template>

<style scoped>
.demo {
  --remco-chart-surface: light-dark(#f1f2ee, #0e0e0e);
}

.moments {
  display: flex;
  gap: 4px;
  justify-content: center;
  margin-top: 16px;
}

button {
  padding: 8px 14px;
  border: 0;
  border-radius: 999px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
  opacity: 0.66;
  cursor: pointer;
  transition: opacity 0.2s ease, background-color 0.2s ease;
}

button:hover,
button[aria-pressed='true'] {
  opacity: 1;
}

button[aria-pressed='true'] {
  background: rgb(255 255 255 / 0.12);
}
</style>
