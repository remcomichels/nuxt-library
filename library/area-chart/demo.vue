<script setup lang="ts">
import { computed, ref } from 'vue'
import AreaChart from './AreaChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// Skerrow is a made-up island. Megawatts, every half hour.
const wave = (hour: number, high: number, length: number) => Math.cos((hour - high) / length * Math.PI * 2)
const bell = (hour: number, noon: number, wide: number) => Math.exp(-(((hour - noon) / wide) ** 2))
const seasons = {
  Summer: { wind: (hour: number) => 2.8 - 0.8 * wave(hour, 5, 24) + 0.25 * wave(hour, 15, 9), sun: (hour: number) => 7.6 * bell(hour, 12.7, 4) },
  Winter: { wind: (hour: number) => 6.5 + 1.1 * wave(hour, 20, 17) + 0.4 * wave(hour, 4, 10), sun: (hour: number) => 2.1 * bell(hour, 12.2, 2.2) },
}
const season = ref<keyof typeof seasons>('Summer')
const data = computed(() => Array.from({ length: 49 }, (_, i) => {
  const hour = i / 2
  const sun = seasons[season.value].sun(hour)
  return {
    time: `${String(Math.floor(hour)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
    tide: 2.8 + 1.6 * wave(hour, 2.4, 12.4), wind: seasons[season.value].wind(hour), sun: sun < 0.05 ? 0 : sun,
  }
}))
const series = [{ key: 'tide', label: 'Tide' }, { key: 'wind', label: 'Wind' }, { key: 'sun', label: 'Sun' }]
const power = (value: number) => `${value.toFixed(1)} MW`
</script>

<template>
  <section class="demo">
    <header class="head">
      <h3 class="title">{{ title ?? 'A day of power on Skerrow, in MW' }}</h3>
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
  --remco-chart-surface: light-dark(#f1f2ee, #0e0e0e);

  max-width: 720px;
  margin: 0 auto;
  padding: 16px 0;
  color: light-dark(#0e0e0e, #f1f2ee);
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
  background: light-dark(#0e0e0e, #f1f2ee);
  color: light-dark(#f1f2ee, #0e0e0e);
}
</style>
