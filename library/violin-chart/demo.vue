<script setup lang="ts">
import { computed, ref } from 'vue'
import ViolinChart from './ViolinChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A made-up gallery that times how long people stand still in front of a painting. Some glance, some stay.
// Per painting and audience: seconds of a glance, seconds of a real look, the part that really looks, and how many people.
type Looks = [glance: number, look: number, part: number, people: number]
const PAINTINGS: Array<{ painting: string, day: { alone: Looks, together: Looks }, night: { alone: Looks, together: Looks } }> = [
  { painting: 'Low Tide', day: { alone: [12, 38, 0.6, 84], together: [10, 24, 0.35, 110] }, night: { alone: [16, 52, 0.75, 52], together: [13, 36, 0.5, 90] } },
  { painting: 'Two Chairs', day: { alone: [18, 30, 0.4, 70], together: [26, 47, 0.7, 96] }, night: { alone: [20, 33, 0.5, 48], together: [30, 58, 0.8, 104] } },
  { painting: 'The Baker', day: { alone: [9, 21, 0.3, 92], together: [11, 26, 0.45, 120] }, night: { alone: [11, 25, 0.4, 60], together: [14, 34, 0.55, 88] } },
  { painting: 'Red Field', day: { alone: [8, 62, 0.5, 76], together: [9, 34, 0.25, 98] }, night: { alone: [10, 70, 0.65, 58], together: [12, 48, 0.4, 80] } },
]

/** The same people on every visit: numbers that look random but aren't. Whole tenths, so server and browser agree. */
function crowd([glance, look, part, people]: Looks, seed: number): number[] {
  let state = seed
  const random = () => (state = state * 16807 % 2147483647) / 2147483647
  return Array.from({ length: people }, () => {
    const middle = random() < part ? look : glance
    const bell = (random() + random() + random() + random() - 2) * 1.75
    return Math.round(Math.max(1.5, middle + bell * (2 + middle * 0.17)) * 10) / 10
  })
}

const moments = { day: 'Daytime', night: 'Late opening' } as const
const moment = ref<keyof typeof moments>('day')
const data = computed(() => PAINTINGS.map((one, i) => {
  const [alone, together] = [crowd(one[moment.value].alone, 1009 + i * 97), crowd(one[moment.value].together, 4001 + i * 131)]
  return { painting: one.painting, alone, together, everyone: [...alone, ...together] }
}))
// Two series back to back need two series.
const split = computed(() => props.settings?.side === 'split')
const series = computed(() => split.value ? [{ key: 'alone', label: 'Alone' }, { key: 'together', label: 'With someone' }] : [{ key: 'everyone', label: 'Everyone' }])
const median = computed(() => {
  const all = data.value.flatMap(row => row.everyone).sort((a, b) => a - b)
  return Math.round(all[Math.floor(all.length / 2)]!)
})
</script>

<template>
  <div class="demo">
    <div class="top">
      <div>
        <p class="name">{{ title ?? 'How long people look at a painting' }}</p>
        <p class="median">{{ median }} seconds</p>
      </div>
      <div class="moments" role="group" aria-label="Time of day">
        <button v-for="(name, key) in moments" :key type="button" :aria-pressed="moment === key" @click="moment = key">{{ name }}</button>
      </div>
    </div>
    <ViolinChart
      :data x="painting" :series :format="value => `${value} s`"
      :label="`How many seconds visitors look at each of four paintings. ${moments[moment]}.`" v-bind="settings"
    />
  </div>
</template>

<style scoped>
.demo {
  --remco-chart-1: #8d78ee;
  --remco-chart-2: #cf7f12;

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

.median {
  font-size: 40px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1.1;
}

.moments {
  display: flex;
  gap: 4px;
}

.moments button {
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

.moments button:hover {
  opacity: 1;
}

.moments button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 12%, transparent);
  opacity: 1;
}

.moments button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
