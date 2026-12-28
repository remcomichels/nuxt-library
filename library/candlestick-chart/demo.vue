<script setup lang="ts">
import { computed, ref } from 'vue'
import CandlestickChart from './CandlestickChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A made-up berry auction, from 1 August to 21 September.
const berries = [
  { name: 'Cloudberry', price: 21, trend: [0, 5, 3, 11, 8, 15], swing: 1.5, crates: 420 },
  { name: 'Lingonberry', price: 14, trend: [0, -1, 2, -3, -5, -4], swing: 0.9, crates: 980 },
  { name: 'Sea buckthorn', price: 30, trend: [0, 4, 9, 6, -2, 3], swing: 2, crates: 260 },
]
const DAYS = 52
const chosen = ref(0)
const cursor = ref<'column' | 'cross'>('cross')

// Always the same "chance" from -1 to 1, so server and browser agree.
const chance = (n: number) => (n * 7919 + n * n * 104729) % 2003 / 1001 - 1

const data = computed(() => {
  const { price, trend, swing, crates } = berries[chosen.value]!
  const cents = (value: number) => Math.round(value * 100) / 100
  const closeOf = (day: number) => {
    const at = Math.max(0, day) / DAYS * (trend.length - 1)
    const before = trend[Math.floor(at)]!
    return cents(price + before + (trend[Math.ceil(at)]! - before) * (at % 1) + chance(day + 60 * chosen.value + 3) * swing)
  }
  return Array.from({ length: DAYS }, (_, day) => {
    const open = closeOf(day - 1)
    const close = closeOf(day)
    const wick = (n: number) => (0.15 + Math.abs(chance(day * 3 + n)) * 0.75) * swing
    return {
      day: day < 31 ? `${day + 1} Aug` : `${day - 30} Sep`, open, close,
      high: cents(Math.max(open, close) + wick(1)), low: cents(Math.min(open, close) - wick(2)),
      volume: Math.round(crates * (0.45 + Math.abs(close - open) / swing * 0.5 + Math.abs(chance(day + 11)) * 0.3)),
    }
  })
})
</script>

<template>
  <div class="auction">
    <div class="head">
      <p>{{ title ?? 'Harvest auction, euros per kilo' }}</p>
      <div class="berries" role="group" aria-label="Berry">
        <button v-for="(berry, i) in berries" :key="berry.name" type="button" :aria-pressed="chosen === i" @click="chosen = i">{{ berry.name }}</button>
      </div>
    </div>
    <CandlestickChart :data x="day" :label="`Price per kilo of ${berries[chosen]!.name.toLowerCase()} at the harvest auction, per day`" :cursor="settings ? undefined : cursor" v-bind="settings" />
    <!-- The Playground has its own setting for this. -->
    <div v-if="!settings" class="foot">
      <div class="berries" role="group" aria-label="Cursor">
        <button v-for="name in ['cross', 'column'] as const" :key="name" type="button" :aria-pressed="cursor === name" @click="cursor = name">{{ name === 'cross' ? 'Cross' : 'Column' }}</button>
      </div>
      <p v-if="cursor === 'cross'" class="hint">Press and hold to see all values, then drag.</p>
    </div>
  </div>
</template>

<style scoped>
.auction {
  --remco-candlestick-chart-rising: #d28e05;
  --remco-candlestick-chart-falling: #7a78ee;
}

.head {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.foot {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: center;
  margin-top: 16px;
}

p.hint {
  font-size: 13px;
  opacity: 0.65;
}

p {
  margin: 0;
  font-size: 15px;
}

.berries {
  display: flex;
  gap: 4px;
}

button {
  padding: 6px 10px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
  opacity: 0.65;
  transition: opacity 0.2s ease, background 0.2s ease;
}

button:hover,
button[aria-pressed='true'] {
  opacity: 1;
}

button[aria-pressed='true'] {
  background: rgb(255 255 255 / 0.1);
}

button:focus-visible {
  outline: 2px solid currentcolor;
}
</style>
