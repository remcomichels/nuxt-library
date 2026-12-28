<script setup lang="ts">
import { computed, ref } from 'vue'
import GanttChart from './GanttChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// A made-up workshop that restores a tram from 1931. When the lacquer dries
// slowly, everything after it moves.
const slow = ref(false)
const later = (date: string, days: number) => slow.value ? new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10) : date

const data = computed(() => [
  { name: 'Lift the body', group: 'Body', from: '2027-03-01', to: '2027-03-07', progress: 100 },
  { name: 'Rewind the motors', group: 'Technique', from: '2027-03-08', to: '2027-04-18', progress: 70, after: 'Lift the body', deadline: '2027-04-25' },
  { name: 'New oak frame', group: 'Body', from: '2027-03-08', to: '2027-04-04', progress: 100, after: 'Lift the body', deadline: '2027-04-04' },
  { name: 'Copper roof', group: 'Body', from: '2027-04-05', to: '2027-04-21', progress: 45, after: 'New oak frame' },
  { name: 'Seven coats of lacquer', group: 'Finish', from: '2027-04-22', to: later('2027-05-16', 10), progress: 0, after: 'Copper roof', deadline: '2027-05-19' },
  { name: 'Wiring and lamps', group: 'Technique', from: '2027-04-26', to: '2027-05-12', progress: 0, after: 'Copper roof' },
  { name: 'Benches back in', group: 'Finish', from: later('2027-05-17', 10), to: later('2027-05-28', 10), progress: 0, after: ['Seven coats of lacquer', 'Wiring and lamps'] },
  { name: 'Test runs at night', group: 'Technique', from: later('2027-05-31', 10), to: later('2027-06-10', 10), progress: 0, after: ['Benches back in', 'Rewind the motors'] },
  { name: 'First passengers', group: 'Finish', from: later('2027-06-12', 10), milestone: true, after: 'Test runs at night' },
])
const today = computed(() => String(props.settings?.today || '2027-04-14'))
</script>

<template>
  <div class="demo">
    <div class="top">
      <div>
        <p class="name">{{ title ?? 'Tram 9 goes back on the rails' }}</p>
        <p class="date">{{ slow ? '22' : '12' }} June 2027</p>
      </div>
      <button type="button" :aria-pressed="slow" @click="slow = !slow">Lacquer dries slowly</button>
    </div>
    <GanttChart :data label="The restoration of tram 9, from March to June 2027" v-bind="settings" :today />
  </div>
</template>

<style scoped>
.demo {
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

.date {
  font-size: 32px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1.15;
}

button {
  min-height: 34px;
  padding: 0 14px;
  border: 1px solid color-mix(in srgb, currentcolor 22%, transparent);
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 12%, transparent);
}

button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
