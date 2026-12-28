<script setup lang="ts">
import { computed, ref } from 'vue'
import ProfitLossChart from './ProfitLossChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A made-up sauna on a raft. Warm in winter, quiet in summer.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const YEARS = [
  { name: 'Year one', results: [-6200, -9400, -8100, -5900, -6800, -7400, -8800, -5200, -2100, 900, 2600, 1800] },
  { name: 'Year two', results: [3900, 4700, 2200, -1400, -3800, -5100, -5600, -4300, -900, 3100, 6400, 7200] },
  { name: 'Year three', results: [9800, 11200, 7600, 3400, 800, -1900, -2600, -700, 3300, 7900, 11800, 13400] },
]
const year = ref(1)
const data = computed(() => MONTHS.map((month, i) => ({ month, result: YEARS[year.value]!.results[i]! })))
const euro = (value: number) => `${value < 0 ? '−' : ''}€${Math.abs(value).toLocaleString('en-US')}`
const total = computed(() => {
  const sum = YEARS[year.value]!.results.reduce((all, result) => all + result, 0)
  return `${sum > 0 ? '+' : ''}${euro(sum)}`
})
</script>

<template>
  <section class="sauna">
    <header>
      <div>
        <p class="name">{{ title ?? 'Løyra, a sauna on a raft' }}</p>
        <p class="total">{{ total }}</p>
      </div>
      <div class="years" role="group" aria-label="Year">
        <button v-for="(item, i) in YEARS" :key="item.name" type="button" :aria-pressed="year === i" @click="year = i">{{ item.name }}</button>
      </div>
    </header>
    <ProfitLossChart :data x="month" y="result" :format="euro" label="Result per month of a floating sauna, in euros" v-bind="settings" />
  </section>
</template>

<style scoped>
.sauna {
  padding: 24px 20px;
}

header {
  display: flex;
  flex-wrap: wrap;
  gap: 16px 24px;
  align-items: end;
  justify-content: space-between;
  margin-bottom: 12px;
}

p {
  margin: 0;
}

.name {
  font-size: 14px;
  line-height: 1.4;
  opacity: 0.66;
}

.total {
  font-size: 40px;
  font-weight: 500;
  line-height: 1.15;
  letter-spacing: -0.03em;
}

.years {
  display: flex;
  gap: 2px;
  margin-left: -12px;
}

button {
  padding: 7px 12px;
  border: 0;
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  opacity: 0.66;
  transition: opacity 0.2s ease, background-color 0.2s ease;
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
