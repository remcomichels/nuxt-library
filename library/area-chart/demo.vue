<script setup lang="ts">
import { computed, ref } from 'vue'
import AreaChart from './AreaChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()

// Skerrow is a made-up island. Megawatts, every two hours.
const tide = [3.1, 4.4, 3.6, 1.8, 1.2, 2.6, 4.3, 3.9, 2.1, 1.1, 2.2, 4, 3.5]
const seasons = {
  Summer: {
    wind: [2.6, 2.2, 1.9, 1.7, 2, 2.4, 2.9, 3.4, 3.8, 3.6, 3.2, 2.9, 2.7],
    sun: [0, 0, 0.1, 1.4, 4.1, 6.6, 7.6, 7.1, 5.2, 2.6, 0.6, 0, 0],
  },
  Winter: {
    wind: [6.2, 6.8, 7.4, 6.9, 5.8, 5.1, 4.9, 5.6, 6.7, 7.7, 8.1, 7.4, 6.6],
    sun: [0, 0, 0, 0, 0.4, 1.5, 2.1, 1.3, 0.2, 0, 0, 0, 0],
  },
}
const season = ref<keyof typeof seasons>('Summer')
const data = computed(() => tide.map((value, i) => ({
  time: `${String(i * 2).padStart(2, '0')}:00`, tide: value, wind: seasons[season.value].wind[i]!, sun: seasons[season.value].sun[i]!,
})))
const series = [{ key: 'tide', label: 'Tide' }, { key: 'wind', label: 'Wind' }, { key: 'sun', label: 'Sun' }]
const power = (value: number) => `${value.toFixed(1)} MW`
</script>

<template>
  <section class="demo">
    <header class="head">
      <h3 class="title">A day of power on Skerrow, in MW</h3>
      <div class="seasons" role="group" aria-label="Season">
        <button v-for="(_, name) in seasons" :key="name" type="button" :aria-pressed="season === name" @click="season = name">{{ name }}</button>
      </div>
    </header>
    <AreaChart :data x="time" :series label="Power from tide, wind and sun on the island of Skerrow during one day, in megawatts" :format="power" v-bind="settings" />
  </section>
</template>

<style scoped>
.demo {
  --remco-chart-1: #199e70;
  --remco-chart-2: #3987e5;
  --remco-chart-3: #c98500;
  --remco-chart-surface: #0e0e0e;

  max-width: 720px;
  margin: 0 auto;
  padding: 16px 0;
  color: #f1f2ee;
}

.head {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.title {
  margin: 0;
  font-size: 22px;
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.015em;
}

.seasons {
  display: flex;
  padding: 3px;
  border-radius: 99px;
  background: rgb(255 255 255 / 0.08);
}

.seasons button {
  padding: 6px 14px;
  border: 0;
  border-radius: 99px;
  background: none;
  color: rgb(255 255 255 / 0.7);
  font-family: inherit;
  font-weight: 500;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
}

.seasons button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}

.seasons button[aria-pressed='true'] {
  background: #f1f2ee;
  color: #0e0e0e;
}
</style>
