<script setup lang="ts">
import { computed, ref } from 'vue'
import SankeyChart from './SankeyChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const nodes = [
  { id: 'mist', label: 'Mist Terrace', color: '#7d9b8c' }, { id: 'river', label: 'River Garden', color: '#7d9b8c' }, { id: 'old', label: 'Old Grove', color: '#7d9b8c' },
  { id: 'spring', label: 'Spring', color: '#a3a88a' }, { id: 'summer', label: 'Summer', color: '#a3a88a' }, { id: 'autumn', label: 'Autumn', color: '#a3a88a' },
  { id: 'white', label: 'White tea', color: '#8f86d8' }, { id: 'green', label: 'Green tea', color: '#1fa37a' },
  { id: 'oolong', label: 'Oolong', color: '#c98a1c' }, { id: 'black', label: 'Black tea', color: '#cf4a3c' },
]
const pairs = [
  ['mist', 'spring'], ['mist', 'summer'], ['river', 'spring'], ['river', 'summer'], ['river', 'autumn'], ['old', 'summer'], ['old', 'autumn'],
  ['spring', 'white'], ['spring', 'green'], ['summer', 'green'], ['summer', 'oolong'], ['summer', 'black'], ['autumn', 'oolong'], ['autumn', 'black'], ['old', 'black'],
] as const
// Kilos of leaf, in the order of `pairs`.
const years = [
  { name: 'Mild year', kilos: [420, 260, 310, 380, 190, 240, 310, 210, 520, 230, 340, 310, 220, 280, 130] },
  { name: 'Wet spring', kilos: [690, 180, 520, 240, 120, 150, 230, 430, 780, 140, 210, 220, 130, 220, 90] },
  { name: 'Long autumn', kilos: [240, 200, 180, 290, 460, 210, 620, 110, 310, 130, 290, 280, 520, 560, 210] },
]
const year = ref(0)
const links = computed(() => pairs.map(([from, to], i) => ({ from, to, value: years[year.value]!.kilos[i]! })))
</script>

<template>
  <div class="tea">
    <header>
      <p>{{ title ?? 'From garden to cup' }}, <span>kilos of leaf</span></p>
      <div>
        <button v-for="({ name }, i) in years" :key="name" type="button" :aria-pressed="year === i" @click="year = i">{{ name }}</button>
      </div>
    </header>
    <SankeyChart :links :nodes :height="380" label="Kilos of tea leaf from three gardens, through three harvests, to four kinds of tea" v-bind="settings" />
  </div>
</template>

<style scoped>
.tea {
  padding: 20px 16px;
}

header {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;
}

p {
  margin: 0;
  font-size: 15px;
}

p span {
  opacity: 0.6;
}

header div {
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
  opacity: 0.6;
  cursor: pointer;
  transition: opacity 0.2s, background 0.2s;
}

button:hover {
  opacity: 1;
}

button[aria-pressed='true'] {
  background: rgb(255 255 255 / 0.1);
  opacity: 1;
}
</style>
