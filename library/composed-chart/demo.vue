<script setup lang="ts">
import { computed, ref } from 'vue'
import ComposedChart from './ComposedChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// Loaves per day in three shops of a made-up bakery. Weekends are busy, except at the station.
const shops = [
  {
    name: 'Harbour', limit: 420,
    baked: [210, 220, 240, 260, 330, 410, 390, 200, 230, 240, 280, 340, 420, 400],
    sold: [180, 204, 228, 251, 318, 410, 352, 171, 219, 233, 266, 331, 420, 371],
    ordered: [60, 70, 74, 90, 140, 215, 190, 58, 72, 80, 104, 150, 236, 204],
  },
  {
    name: 'Station', limit: 360,
    baked: [340, 350, 350, 340, 300, 120, 90, 350, 360, 350, 340, 310, 130, 90],
    sold: [322, 341, 350, 318, 262, 96, 61, 337, 360, 344, 325, 281, 104, 70],
    ordered: [110, 118, 124, 116, 82, 24, 12, 114, 128, 122, 112, 88, 30, 15],
  },
  {
    name: 'Hilltop', limit: 240,
    baked: [90, 90, 110, 120, 160, 230, 240, 90, 100, 110, 130, 170, 240, 240],
    sold: [64, 81, 92, 113, 149, 224, 240, 72, 88, 104, 119, 158, 240, 231],
    ordered: [30, 34, 41, 52, 78, 132, 150, 32, 38, 46, 57, 86, 144, 156],
  },
]
const series = [
  { key: 'baked', label: 'Baked', type: 'bar' as const },
  { key: 'sold', label: 'Sold', type: 'line' as const },
  { key: 'ordered', label: 'Ordered ahead', type: 'area' as const },
]

const chosen = ref(0)
const shop = computed(() => shops[chosen.value]!)
const data = computed(() => shop.value.baked.map((baked, i) => ({
  day: `${i + 2} Mar`, baked, sold: shop.value.sold[i]!, ordered: shop.value.ordered[i]!,
})))
// The playground also passes on settings that nobody has filled in yet.
const target = computed(() => typeof props.settings?.target === 'number' ? props.settings.target : shop.value.limit)
</script>

<template>
  <div class="demo">
    <div class="top">
      <p>{{ title ?? 'Loaves per day' }}</p>
      <div class="shops">
        <button v-for="(item, i) in shops" :key="item.name" type="button" :aria-pressed="chosen === i" @click="chosen = i">{{ item.name }}</button>
      </div>
    </div>
    <ComposedChart
      :data x="day" :series target-label="Oven limit" :label="`Loaves baked, sold and ordered ahead per day in the ${shop.name} shop`"
      v-bind="settings" :target
    />
  </div>
</template>

<style scoped>
.demo {
  --remco-chart-surface: light-dark(#f1f2ee, #0e0e0e);
  --remco-chart-1: #a86a14;
  --remco-chart-2: #45a5e6;
  --remco-chart-3: #d4688f;
}

.top {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 20px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}

.top p {
  margin: 0;
  font-size: 18px;
  font-weight: 500;
}

.shops {
  display: flex;
  gap: 4px;
}

.shops button {
  padding: 6px 12px;
  border: 0;
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  opacity: 0.7;
  cursor: pointer;
  transition: opacity 0.2s, background 0.2s;
}

.shops button:hover {
  opacity: 1;
}

.shops button[aria-pressed="true"] {
  background: rgb(255 255 255 / 0.12);
  opacity: 1;
}

.shops button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
