<script setup lang="ts">
import { computed, ref } from 'vue'
import BoxPlotChart from './BoxPlotChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// Made-up ferries between made-up islands: how many minutes late each crossing arrived. Below zero is early.
const ROUTES = [
  {
    route: 'Hestø',
    summer: [-4, -3, -2, -2, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 9, 18],
    winter: [-2, -1, 0, 1, 2, 3, 3, 4, 5, 5, 6, 7, 8, 9, 10, 11, 13, 15, 18, 34],
  },
  {
    route: 'Lunde',
    summer: [-3, -1, 0, 1, 2, 3, 3, 4, 5, 5, 6, 6, 7, 8, 9, 10, 11, 12, 14, 16],
    winter: [1, 3, 5, 6, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 20, 22, 24, 27, 31, 52],
  },
  {
    route: 'Vikhus',
    summer: [2, 3, 5, 6, 7, 8, 8, 9, 10, 11, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25],
    winter: [6, 9, 11, 13, 15, 17, 18, 20, 21, 23, 24, 26, 28, 30, 32, 35, 38, 42, 47, 55],
  },
  {
    route: 'Askvær',
    summer: [-5, -4, -4, -3, -2, -2, -1, -1, 0, 0, 1, 1, 1, 2, 2, 3, 4, 5, 6, 13],
    winter: [-3, -2, -1, -1, 0, 0, 1, 2, 2, 3, 3, 4, 5, 5, 6, 7, 8, 9, 11, 24],
  },
  {
    route: 'Ytterby',
    summer: [0, 2, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 17, 19, 21, 23, 26, 29, 33],
    winter: [4, 7, 10, 12, 14, 16, 19, 22, 24, 27, 29, 32, 35, 37, 40, 43, 46, 50, 54, 59],
  },
]
const data = ROUTES.map(row => ({ ...row, year: [...row.summer, ...row.winter] }))

// All dots together ask for a comparison, so that look starts with the seasons apart.
const bySeason = ref(props.settings?.points === true)
const series = computed(() => bySeason.value
  ? [{ key: 'winter', label: 'Winter' }, { key: 'summer', label: 'Summer' }]
  : [{ key: 'year', label: 'All year' }])
const minutes = (value: number) => `${value < 0 ? '−' : ''}${Math.round(Math.abs(value) * 10) / 10} min`
</script>

<template>
  <div class="demo">
    <div class="top">
      <div>
        <p class="name">{{ title ?? 'Island ferries, minutes late' }}</p>
        <p class="typical">8 min <span>is typical</span></p>
      </div>
      <div class="split" role="group" aria-label="Boxes">
        <button type="button" :aria-pressed="!bySeason" @click="bySeason = false">All year</button>
        <button type="button" :aria-pressed="bySeason" @click="bySeason = true">By season</button>
      </div>
    </div>
    <BoxPlotChart
      :data x="route" :series :format="minutes"
      label="How many minutes late the ferries to five islands arrive" v-bind="settings"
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
  gap: 12px 24px;
  align-items: end;
  justify-content: space-between;
  margin-bottom: 24px;
}

.top p {
  margin: 0;
}

.name {
  font-size: 13px;
  line-height: 1.4;
  opacity: 0.66;
}

.typical {
  font-size: 40px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1.1;
}

.typical span {
  font-size: 16px;
  font-weight: 400;
  letter-spacing: 0;
  opacity: 0.66;
}

.split {
  display: flex;
  gap: 4px;
}

.split button {
  min-height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  opacity: 0.66;
}

.split button:hover {
  opacity: 1;
}

.split button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 10%, transparent);
  opacity: 1;
}

.split button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
