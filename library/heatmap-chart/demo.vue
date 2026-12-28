<script setup lang="ts">
import { computed, ref } from 'vue'
import HeatmapChart from './HeatmapChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const hours = Array.from({ length: 15 }, (_, i) => `${i + 8}:00`)

// A made-up sauna on a pier. Every season has a morning and an evening peak.
const seasons = {
  Winter: { morning: 10, evening: 18.5, mornings: 22, evenings: 58, busy: [0.55, 0.6, 0.72, 0.8, 1.1, 1.45, 1.2] },
  Summer: { morning: 8.5, evening: 21, mornings: 66, evenings: 78, busy: [0.4, 0.45, 0.5, 0.55, 0.8, 0.9, 0.75] },
}
const season = ref<keyof typeof seasons>('Winter')
const data = computed(() => {
  const { morning, evening, mornings, evenings, busy } = seasons[season.value]
  const hill = (hour: number, top: number, wide: number) => Math.exp(-(((hour - top) / wide) ** 2))
  return days.flatMap((y, d) => hours.map((x, h) => {
    const hour = h + 8
    const closed = (d === 0 && hour < 13) || (d === 2 && hour >= 14 && hour < 16)
    const guests = (mornings * hill(hour, morning, 1.9) + evenings * hill(hour, evening - (d > 4 ? 1.5 : 0), 3)) * busy[d]!
    return { x, y, value: closed ? null : Math.round(guests + (d * 5 + h * 3) % 7) }
  }))
})
</script>

<template>
  <div class="sauna">
    <div class="head">
      <p>{{ title ?? 'Guests in the pier sauna' }}</p>
      <div class="seasons">
        <button v-for="(_, name) in seasons" :key="name" type="button" :aria-pressed="season === name" @click="season = name">{{ name }}</button>
      </div>
    </div>
    <HeatmapChart
      :data :columns="hours" :rows="days" :min="0" :max="90" :height="300" missing="Closed"
      label="Guests in the sauna for every hour of the week" v-bind="settings"
    />
  </div>
</template>

<style scoped>
.sauna {
  --remco-heatmap-chart-low: light-dark(#f7dcc8, #38201a);
  --remco-heatmap-chart-high: light-dark(#a33c14, #ffb27a);
  --remco-chart-surface: light-dark(#f1f2ee, #0e0e0e);
}

.head {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.head p {
  margin: 0;
  font-size: 18px;
}

.seasons {
  display: flex;
  gap: 4px;
}

button {
  padding: 6px 14px;
  border: 0;
  border-radius: 99px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  opacity: 0.66;
  transition: opacity 0.2s ease, background-color 0.2s ease;
}

button:hover {
  opacity: 1;
}

button[aria-pressed='true'] {
  background: rgb(255 178 122 / 0.16);
  opacity: 1;
}

button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
