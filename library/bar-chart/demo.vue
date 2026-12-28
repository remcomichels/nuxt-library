<script setup lang="ts">
import { computed, ref } from 'vue'
import BarChart from './BarChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A made-up glacier. Its year starts in October, when the first snow stays.
const MONTHS = ['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep']
const YEARS = {
  1986: { snow: [26, 41, 52, 58, 49, 44, 33, 18, 7, 3, 4, 12], melt: [6, 2, 0, 0, 0, 3, 9, 24, 52, 78, 69, 31] },
  2006: { snow: [21, 36, 49, 51, 46, 38, 27, 13, 4, 1, 2, 8], melt: [11, 4, 1, 0, 1, 6, 16, 37, 71, 98, 90, 46] },
  2026: { snow: [14, 29, 44, 47, 38, 31, 19, 8, 2, 0, 1, 5], melt: [19, 8, 3, 1, 4, 12, 27, 54, 93, 124, 117, 65] },
}
type Year = keyof typeof YEARS
const year = ref<Year>(1986)

const data = computed(() => MONTHS.map((month, i) => {
  const { snow, melt } = YEARS[year.value]
  return { month, snow: snow[i]!, melt: -melt[i]!, balance: snow[i]! - melt[i]! }
}))
const balance = computed(() => data.value.reduce((sum, row) => sum + row.balance, 0))
const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}`
// Values at the ends need one series: then it shows the balance.
const series = computed(() => props.settings?.values
  ? [{ key: 'balance', label: 'Balance' }]
  : [{ key: 'snow', label: 'Snow gained' }, { key: 'melt', label: 'Ice lost' }])
</script>

<template>
  <div class="demo">
    <div class="top">
      <div>
        <p class="name">{{ title ?? 'Varde glacier, ice per year' }}</p>
        <p class="balance">{{ signed(balance) }} cm</p>
      </div>
      <div class="years" role="group" aria-label="Year">
        <button v-for="(_, option) in YEARS" :key="option" type="button" :aria-pressed="year === Number(option)" @click="year = Number(option) as Year">{{ option }}</button>
      </div>
    </div>
    <BarChart
      :data x="month" :series stack :format="value => signed(value)"
      :label="`Snow gained and ice lost on the Varde glacier in ${year}, in centimetres per month`" v-bind="settings"
    />
  </div>
</template>

<style scoped>
.demo {
  --remco-chart-1: #3d9bd1;
  --remco-chart-2: #e2683c;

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

.balance {
  font-size: 40px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1.1;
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
  background: rgb(255 255 255 / 0.1);
  opacity: 1;
}

.years button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
