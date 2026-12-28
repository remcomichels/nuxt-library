<script setup lang="ts">
import { computed, ref } from 'vue'
import RingChart from './RingChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const weeks = [
  { distance: 41, climb: 1650, nights: 2 },
  { distance: 87, climb: 3900, nights: 3 },
  { distance: 112, climb: 5480, nights: 6 },
]
const week = ref(2)
const units: Record<string, string> = { Walked: ' km', Climbed: ' m' }

const data = computed(() => {
  const { distance, climb, nights } = weeks[week.value]!
  return [
    { label: 'Walked', value: distance, max: 140 },
    { label: 'Climbed', value: climb, max: 4200 },
    { label: 'Nights in the tent', value: nights, max: 7 },
  ]
})
const format = (value: number, ring: { label: string }) => `${value.toLocaleString('en-US')}${units[ring.label] ?? ''}`
</script>

<template>
  <div class="trail">
    <p v-if="title" class="heading">{{ title }}</p>
    <RingChart :data :format label="A walk through the Orrin hills, compared with the plan" v-bind="settings">
      <p class="caption">Week</p>
      <p class="week">{{ week + 1 }}</p>
    </RingChart>
    <div class="weeks" role="group" aria-label="Choose a week">
      <button v-for="(_, i) in weeks" :key="i" type="button" :aria-pressed="week === i" @click="week = i">Week {{ i + 1 }}</button>
    </div>
  </div>
</template>

<style scoped>
.heading {
  margin: 0 0 16px;
  font-size: 18px;
  line-height: 1.3;
  text-align: center;
}

.trail {
  --remco-chart-1: #ef6a3c;
  --remco-chart-2: #2fa58a;
  --remco-chart-3: #a184ea;

  padding: 16px;
}

.caption,
.week {
  margin: 0;
  line-height: 1;
}

.caption {
  font-size: 13px;
  opacity: 0.66;
}

.week {
  margin-top: 4px;
  font-size: 56px;
  font-weight: 500;
  letter-spacing: -0.04em;
}

.weeks {
  display: flex;
  gap: 6px;
  justify-content: center;
  margin-top: 28px;
}

button {
  padding: 8px 14px;
  border: 0;
  border-radius: 99px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 14px;
  line-height: 1.4;
  cursor: pointer;
  opacity: 0.66;
  transition: background-color 0.2s ease, opacity 0.2s ease;
}

button:hover {
  opacity: 1;
}

button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 14%, transparent);
  opacity: 1;
}

button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
