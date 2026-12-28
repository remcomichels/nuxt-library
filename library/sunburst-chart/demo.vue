<script setup lang="ts">
import { computed, ref } from 'vue'
import SunburstChart from './SunburstChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// The budget of a made-up short film, in euros. Three versions of the same plan.
const versions = ['First plan', 'After the storm', 'Final cut']
const version = ref(0)
const pick = (...amounts: number[]) => amounts[version.value]!
const data = computed(() => ({
  label: props.title ?? 'Salt Season',
  children: [
    { label: 'On set', children: [
      { label: 'Camera', children: [
        { label: 'Lenses', value: pick(5200, 5200, 6100) },
        { label: 'Bodies', value: pick(4100, 4100, 4100) },
        { label: 'Drone', children: [{ label: 'Pilot', value: pick(1900, 3200, 2600) }, { label: 'Permits', value: pick(700, 1100, 900) }, { label: 'Spare parts', value: pick(300, 1900, 1200) }] },
      ] },
      { label: 'Light', children: [{ label: 'Lamps', value: pick(3900, 3300, 3300) }, { label: 'Power', value: pick(2100, 3600, 2900) }] },
      { label: 'Crew', children: [{ label: 'Days', value: pick(9800, 13600, 12400) }, { label: 'Nights', value: pick(3600, 5900, 5200) }] },
    ] },
    { label: 'Places', children: [
      { label: 'Harbour', children: [{ label: 'Boat', value: pick(4800, 8900, 7400) }, { label: 'Quay', value: pick(2300, 2300, 2300) }] },
      { label: 'Lodge', children: [{ label: 'Rooms', value: pick(5400, 7800, 7100) }, { label: 'Food', value: pick(3100, 4300, 4100) }] },
    ] },
    { label: 'Cast', children: [
      { label: 'Leads', children: [{ label: 'Ines', value: pick(5600, 6200, 6200) }, { label: 'Tobe', value: pick(5100, 5600, 5600) }] },
      { label: 'Extras', value: pick(3800, 1700, 2100) },
    ] },
    { label: 'Sound', children: [
      { label: 'Score', children: [{ label: 'Strings', value: pick(4200, 2600, 5200) }, { label: 'Studio', value: pick(2700, 1500, 3100) }] },
      { label: 'Sea', value: pick(2900, 1400, 3300) },
    ] },
    { label: 'Edit', children: [
      { label: 'Cut', value: pick(5200, 3600, 7200) },
      { label: 'Colour', value: pick(3300, 1900, 4600) },
      { label: 'Titles', value: pick(700, 400, 900) },
    ] },
  ],
}))
const format = (value: number) => `€${Math.round(value).toLocaleString('en-US')}`
</script>

<template>
  <div class="demo">
    <div class="versions" role="group" aria-label="Version of the budget">
      <button v-for="(name, i) in versions" :key="name" type="button" :aria-pressed="version === i" @click="version = i">{{ name }}</button>
    </div>
    <SunburstChart :data :format :legend="false" :label="`What the short film ${title ?? 'Salt Season'} costs, part by part`" v-bind="settings" />
  </div>
</template>

<style scoped>
.demo {
  --remco-chart-1: #e0613a;
  --remco-chart-2: #2f9fc4;
  --remco-chart-3: #b98a1f;
  --remco-chart-4: #8f7be8;
  --remco-chart-5: #2ea884;

  padding: 20px;
}

.versions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  justify-content: center;
  margin-bottom: 20px;
}

.versions button {
  padding: 6px 12px;
  border: 0;
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  opacity: 0.66;
  transition: opacity 0.2s ease, background-color 0.2s ease;
}

.versions button:hover,
.versions button[aria-pressed='true'] {
  opacity: 1;
}

.versions button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 14%, transparent);
}

.versions button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
