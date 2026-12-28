<script setup lang="ts">
import { computed, ref } from 'vue'
import RadialChart from './RadialChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A made-up mountain hut. Guests come on foot or on skis, and it freezes for half of the year.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const YEARS = {
  2025: { foot: [20, 24, 38, 70, 142, 236, 348, 372, 254, 128, 34, 26], ski: [196, 248, 226, 118, 22, 0, 0, 0, 0, 6, 62, 158], frost: [-13, -12, -8, -3, 3, 7, 10, 9, 5, 0, -7, -11] },
  2026: { foot: [28, 30, 46, 92, 178, 274, 402, 418, 296, 154, 48, 30], ski: [232, 286, 254, 96, 12, 0, 0, 0, 0, 4, 74, 188], frost: [-10, -11, -5, -1, 5, 10, 13, 12, 7, 2, -4, -9] },
}
type Year = keyof typeof YEARS
const year = ref<Year>(2026)
// One day at the door of the hut, per hour.
const DAY = [0, 0, 0, 0, 2, 9, 18, 14, 8, 10, 17, 26, 38, 34, 24, 19, 22, 28, 20, 11, 6, 3, 1, 0]

const settings = computed(() => props.settings ?? {})
const kind = computed(() => settings.value.shape === 'line' || settings.value.shape === 'area' ? 'frost' : settings.value.clock ? 'day' : 'guests')
const data = computed(() => {
  const now = YEARS[year.value]
  const before = YEARS[2025]
  if (settings.value.clock) {
    const busy = year.value === 2026 ? 1 : 0.8
    return DAY.map((guests, hour) => ({
      moment: `${String(hour).padStart(2, '0')}:00`,
      ...(kind.value === 'frost'
        ? { frost: Math.round(-3 - 7 * Math.cos((hour - 3) / 24 * Math.PI * 2)), before: Math.round(-5 - 6 * Math.cos((hour - 3) / 24 * Math.PI * 2)) }
        : { foot: Math.round(guests * 0.62 * busy), ski: Math.round(guests * 0.38 * busy), before: Math.round(guests * 0.8) }),
    }))
  }
  return MONTHS.map((moment, i) => kind.value === 'frost'
    ? { moment, frost: now.frost[i]!, before: before.frost[i]! }
    : { moment, foot: now.foot[i]!, ski: now.ski[i]!, before: before.foot[i]! + before.ski[i]! })
})
const series = computed(() => kind.value === 'frost' ? [{ key: 'frost', label: String(year.value), color: '#4aa3d8' }] : [{ key: 'foot', label: 'On foot' }, { key: 'ski', label: 'On skis' }])
const texts = {
  frost: { heading: 'Temperature at the hut', label: 'Average temperature at Brattli hut', format: (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}°` },
  day: { heading: 'Guests at the door, hour by hour', label: 'Guests who arrive at Brattli hut per hour', format: undefined },
  guests: { heading: 'Guests at the hut, month by month', label: 'Guests at Brattli hut per month', format: undefined },
}
const text = computed(() => texts[kind.value])
const middle = computed(() => {
  if (kind.value === 'frost') return { center: '', caption: '' }
  const total = data.value.reduce((sum, row) => sum + Number('foot' in row ? row.foot : 0) + Number('ski' in row ? row.ski : 0), 0)
  return { center: total.toLocaleString('en-US'), caption: 'guests' }
})
</script>

<template>
  <div class="hut">
    <div class="top">
      <p class="name">{{ title ?? text.heading }}</p>
      <div class="years" role="group" aria-label="Year">
        <button v-for="(_, option) in YEARS" :key="option" type="button" :aria-pressed="year === Number(option)" @click="year = Number(option) as Year">{{ option }}</button>
      </div>
    </div>
    <RadialChart :data x="moment" :series stack :label="`${text.label}, ${year}`" :format="text.format" compare-label="2025" v-bind="{ ...middle, ...settings, ...(settings.center ? {} : { center: middle.center }), ...(settings.caption ? {} : { caption: middle.caption }) }" />
  </div>
</template>

<style scoped>
.hut {
  --remco-chart-1: #df7d3a;
  --remco-chart-2: #4aa3d8;

  padding: 20px;
}

.top {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.name {
  margin: 0;
  font-size: 18px;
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
  background: color-mix(in srgb, currentcolor 12%, transparent);
  opacity: 1;
}

.years button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
