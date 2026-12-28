<script setup lang="ts">
import { ref } from 'vue'
import LineChart from './LineChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const seasons = [
  { name: 'Last year', coast: [310, 340, 520, 880, 1190, 1640, 2210, 2380, 1420, 790, 420, 390], mountain: [1580, 1890, 1430, 700, 380, 450, 690, 740, 560, 480, 830, 2060] },
  { name: 'This year', coast: [480, 520, 760, 1090, 1480, 2130, 2860, 2940, 1910, 1120, 610, 530], mountain: [1240, 1510, 1180, 640, 420, 610, 980, 1060, 720, 560, 690, 1720] },
].map(({ name, coast, mountain }) => ({ name, data: months.map((month, i) => ({ month, coast: coast[i]!, mountain: mountain[i]! })) }))
const season = ref(1)
</script>

<template>
  <div class="demo">
    <header>
      <p>{{ title ?? 'Nights booked' }} <span>Fennmark Cabins</span></p>
      <div class="buttons">
        <button v-for="({ name }, i) in seasons" :key="name" type="button" :aria-pressed="season === i" @click="season = i">{{ name }}</button>
      </div>
    </header>
    <LineChart
      :data="seasons[season]!.data" x="month" :series="[{ key: 'coast', label: 'Coast' }, { key: 'mountain', label: 'Mountains' }]"
      :reference="{ value: 2500, label: 'Goal' }" label="Nights booked per month, on the coast and in the mountains" v-bind="settings"
    />
  </div>
</template>

<style scoped>
.demo {
  --remco-chart-1: #2fa8b8;
  --remco-chart-2: #e8794a;
  --remco-chart-surface: light-dark(#f1f2ee, #0e0e0e);

  width: 100%;
  color: light-dark(#0e0e0e, #f1f2ee);
}

header {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

p {
  margin: 0;
  font-size: 18px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

span {
  display: block;
  font-size: 13px;
  font-weight: 400;
  letter-spacing: 0;
  opacity: 0.6;
}

.buttons {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 99px;
  background: rgb(255 255 255 / 0.07);
}

button {
  padding: 6px 13px;
  border: 0;
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  opacity: 0.65;
  transition: background-color 0.2s ease, opacity 0.2s ease;
}

button:hover {
  opacity: 1;
}

button[aria-pressed='true'] {
  background: rgb(255 255 255 / 0.13);
  opacity: 1;
}

button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
