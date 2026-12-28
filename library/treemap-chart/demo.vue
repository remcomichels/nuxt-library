<script setup lang="ts">
import { computed, ref } from 'vue'
import TreemapChart from './TreemapChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// The hours of a made-up lighthouse keeper on a rock in the sea, per season.
const seasons = ['Summer', 'Winter']
const season = ref(0)
const pick = (...hours: number[]) => hours[season.value]!
const data = computed(() => ({
  label: 'Skarv Rock',
  children: [
    { label: 'Lamp', children: [
      { label: 'Night watch', children: [{ label: 'First watch', value: pick(210, 480) }, { label: 'Dog watch', value: pick(130, 390) }] },
      { label: 'Polishing', children: [{ label: 'Lens', value: pick(95, 120) }, { label: 'Windows', value: pick(70, 45) }] },
      { label: 'Repairs', value: pick(60, 115) },
    ] },
    { label: 'Rest', children: [
      { label: 'Sleep', value: pick(690, 610) },
      { label: 'Meals', children: [{ label: 'Cooking', value: pick(120, 150) }, { label: 'Eating', value: pick(90, 85) }] },
      { label: 'Naps', value: pick(75, 40) },
    ] },
    { label: 'Sea', children: [
      { label: 'Logbook', children: [{ label: 'Wind', value: pick(48, 85) }, { label: 'Waves', value: pick(42, 72) }, { label: 'Fog', value: pick(25, 58) }] },
      { label: 'Fishing', value: pick(215, 38) },
      { label: 'Boat', value: pick(110, 26) },
    ] },
    { label: 'Garden', children: [
      { label: 'Cabbages', value: pick(135, 14) },
      { label: 'Hens', value: pick(68, 52) },
      { label: 'Stone wall', value: pick(82, 12) },
    ] },
    { label: 'Company', children: [
      { label: 'Letters', value: pick(46, 98) },
      { label: 'Radio', value: pick(38, 134) },
      { label: 'Visitors', value: pick(62, 6) },
    ] },
  ],
}))
const format = (value: number) => `${Math.round(value).toLocaleString('en-US')} h`
</script>

<template>
  <div class="rock">
    <header>
      <p>{{ title ?? 'A lighthouse keeper’s time' }}</p>
      <div role="group" aria-label="Season">
        <button v-for="(name, i) in seasons" :key="name" type="button" :aria-pressed="season === i" @click="season = i">{{ name }}</button>
      </div>
    </header>
    <TreemapChart :data :format label="How the keeper of a lighthouse spends the hours of a season" v-bind="settings" />
  </div>
</template>

<style scoped>
.rock {
  --remco-chart-1: #f0b429;
  --remco-chart-2: #7c9cf5;
  --remco-chart-3: #2bb5a6;
  --remco-chart-4: #8fb84a;
  --remco-chart-5: #ee7d5b;
  --remco-treemap-chart-low: #6b2a5e;

  padding: 20px 16px;
}

header {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

p {
  margin: 0;
  font-size: 17px;
}

header div {
  display: flex;
  gap: 4px;
}

button {
  padding: 6px 12px;
  border: 0;
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  opacity: 0.66;
  transition: opacity 0.2s ease, background-color 0.2s ease;
}

button:hover,
button[aria-pressed='true'] {
  opacity: 1;
}

button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 14%, transparent);
}

button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
