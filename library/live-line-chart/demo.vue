<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import LiveLineChart from './LiveLineChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const WEATHER = { Calm: { wind: 7, gust: 1.4 }, Breeze: { wind: 17, gust: 3 }, Storm: { wind: 46, gust: 8 } }
type Weather = keyof typeof WEATHER

const history = [
  12.4, 13.1, 14.6, 14.2, 13.3, 12.9, 13.8, 15.7, 17.2, 16.8, 15.1, 14.4, 14.9, 16.3, 18.6, 19.4, 18.1, 16.7, 15.8, 16.2,
  17.9, 20.3, 21.1, 19.6, 17.4, 16.1, 15.5, 16.4, 18.2, 18.9, 17.7, 16.0, 14.8, 15.3, 17.1, 19.2, 20.6, 19.9, 18.0, 16.9,
  16.3, 17.0, 18.8, 21.4, 22.3, 20.7, 18.5, 17.2, 16.6, 17.5, 19.1, 19.8, 18.4, 16.5, 15.7, 16.8, 18.7, 20.1, 19.3, 18.2,
]
const weather = ref<Weather>('Breeze')
const wind = ref(history.at(-1)!)
const knots = (value: number) => `${value.toFixed(1)} kn`

let timer: ReturnType<typeof setTimeout> | undefined
let began = 0
let average = WEATHER.Breeze.wind
/** A made-up wind gauge. Like a real one, it reports when it feels like it. */
function blow(): void {
  const { wind: usual, gust } = WEATHER[weather.value]
  const seconds = (performance.now() - began) / 1000
  average += (usual - average) * 0.3
  const wave = Math.cos(seconds * 0.9 + 1.3) + 0.4 * Math.sin(seconds * 0.37) + (Math.random() - 0.5) * 0.2
  wind.value = Math.max(0, average + gust * wave)
  timer = setTimeout(blow, 350 + Math.random() * 700)
}
onMounted(() => {
  began = performance.now()
  timer = setTimeout(blow, 150)
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="station">
    <LiveLineChart
      :value="wind" :data="history" :name="title ?? 'Wind at Skerry Point'" label="Wind speed at Skerry Point lighthouse right now, in knots"
      :seconds="30" :smoothing="1.6" :height="280" :format="knots" v-bind="settings"
    />
    <div class="weather" role="group" aria-label="Weather">
      <button v-for="(_, option) in WEATHER" :key="option" type="button" :aria-pressed="weather === option" @click="weather = option">{{ option }}</button>
    </div>
  </div>
</template>

<style scoped>
.station {
  --remco-chart-1: #2bb3a6;
  --remco-chart-ink: light-dark(#10211d, #eef3f1);

  padding: 24px 20px;
}

.weather {
  display: flex;
  gap: 4px;
  margin-top: 16px;
}

.weather button {
  min-height: 36px;
  padding: 0 16px;
  border: 0;
  border-radius: 18px;
  background: none;
  color: rgb(238 243 241 / 0.7);
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s ease, color 0.2s ease;
}

.weather button:hover {
  color: light-dark(#10211d, #eef3f1);
}

.weather button[aria-pressed='true'] {
  background: rgb(238 243 241 / 0.12);
  color: light-dark(#10211d, #eef3f1);
}

.weather button:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: 2px;
}
</style>
