<script setup lang="ts">
import { computed, ref } from 'vue'
import FunnelChart from './FunnelChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A made-up night train. In the snow week more people board than paid: walk-ins on the platform.
const seasons = [
  { name: 'Summer', values: [18400, 11960, 6620, 4230, 3980] },
  { name: 'Autumn', values: [12100, 6290, 3870, 3020, 2790] },
  { name: 'Snow week', values: [9200, 7180, 5060, 3310, 5240] },
]
const names = ['Looked', 'Chose a bed', 'Left details', 'Paid', 'On board']
const season = ref(0)
const data = computed(() => names.map((label, i) => ({ label, value: seasons[season.value]!.values[i]! })))
</script>

<template>
  <div class="demo">
    <div class="top">
      <p>{{ title ?? 'The night train to Vessmark' }}</p>
      <div class="choices">
        <button v-for="(item, i) in seasons" :key="item.name" type="button" :aria-pressed="season === i" @click="season = i">{{ item.name }}</button>
      </div>
    </div>
    <FunnelChart :data label="From looking at the night train to being on board" v-bind="settings" />
  </div>
</template>

<style scoped>
.demo {
  --remco-funnel-chart-from: #a8452a;
  --remco-funnel-chart-to: #ffc39a;
}

.top {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 28px;
}

p {
  margin: 0;
  font-size: 17px;
  font-weight: 500;
}

.choices {
  display: flex;
  gap: 4px;
}

button {
  padding: 6px 12px;
  border: 0;
  border-radius: 99px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  opacity: 0.66;
  cursor: pointer;
}

button[aria-pressed='true'] {
  background: rgb(255 255 255 / 0.1);
  opacity: 1;
}

button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
