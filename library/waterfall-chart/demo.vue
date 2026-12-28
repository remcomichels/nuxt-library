<script setup lang="ts">
import { computed, ref } from 'vue'
import WaterfallChart from './WaterfallChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// The shared bicycles of Maasholt, a made-up town with a lot of water.
const STEPS = ['In January', 'New', 'Worn out', 'In July', 'Repaired', 'Stolen', 'In the canal']
const YEARS = {
  2025: [420, 205, -118, null, 62, -74, -31],
  2026: [464, 162, -205, null, 148, -38, -57],
}
type Year = keyof typeof YEARS
const year = ref<Year>(2025)
const data = computed(() => STEPS.map((step, i) => ({ step, bikes: YEARS[year.value][i]!, total: step.startsWith('In J') })))
</script>

<template>
  <div class="demo">
    <div class="top">
      <p>{{ title ?? 'The shared bikes of Maasholt' }}</p>
      <div class="years" role="group" aria-label="Year">
        <button v-for="(_, option) in YEARS" :key="option" type="button" :aria-pressed="year === Number(option)" @click="year = Number(option) as Year">{{ option }}</button>
      </div>
    </div>
    <WaterfallChart
      :data x="step" y="bikes" total-label="In total" up-label="Gained" down-label="Lost"
      :label="`How the number of shared bikes in Maasholt changed in ${year}, step by step`" v-bind="settings"
    />
  </div>
</template>

<style scoped>
.demo {
  padding: 20px;
  font-family: inherit;
}

.top {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.top p {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.years {
  display: flex;
  gap: 4px;
}

.years button {
  min-height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  opacity: 0.66;
}

.years button:hover {
  opacity: 1;
}

.years button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 10%, transparent);
  opacity: 1;
}

.years button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
