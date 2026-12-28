<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { isDark, onColorScheme } from '../_shared/colorScheme'
import Globe from './Globe.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const studios: { city: string, team: string, location: [number, number] }[] = [
  { city: 'Amsterdam', team: 'Design and strategy', location: [52.37, 4.9] },
  { city: 'Lisbon', team: 'Motion', location: [38.72, -9.14] },
  { city: 'Cape Town', team: 'Film and photography', location: [-33.92, 18.42] },
  { city: 'New York', team: 'Brand', location: [40.71, -74.01] },
  { city: 'Tokyo', team: 'Engineering', location: [35.68, 139.69] },
]
const amsterdam = studios[0]!

const markers = studios.map(({ city, location }) => ({ location, label: city, size: city === 'Amsterdam' ? 0.08 : 0.05 }))
const arcs = studios.slice(1).map(({ location }) => ({ from: amsterdam.location, to: location }))

const globe = ref<InstanceType<typeof Globe>>()

// On a light page the globe is light too. Its colours are drawn by WebGL, so CSS can't do this.
const root = ref<HTMLElement>()
const look = ref({})
let stop: (() => void) | undefined
onMounted(() => {
  const update = () => {
    const next = root.value && !isDark(root.value) ? { dark: 0, color: '#ffffff', glowColor: '#ffffff' } : {}
    if (JSON.stringify(next) !== JSON.stringify(look.value)) look.value = next
  }
  update()
  stop = onColorScheme(update)
})
onBeforeUnmount(() => stop?.())

const coordinates = ([latitude, longitude]: [number, number]) =>
  `${Math.abs(latitude).toFixed(1)}° ${latitude < 0 ? 'S' : 'N'}, ${Math.abs(longitude).toFixed(1)}° ${longitude < 0 ? 'W' : 'E'}`
</script>

<template>
  <div ref="root" class="demo">
    <section class="layout">
      <Globe ref="globe" class="globe" :markers="markers" :arcs="arcs" v-bind="{ ...look, ...settings }" />
      <div class="caption">
        <h3 class="title">{{ title ?? 'Five studios, one long working day' }}</h3>
        <!-- A variant card has no room for the list. -->
        <ul v-if="!title" class="list">
          <li v-for="studio in studios" :key="studio.city">
            <button type="button" class="studio" @click="globe?.turnTo(...studio.location)">
              <span class="city">{{ studio.city }}</span>
              <span class="team">{{ studio.team }}</span>
              <span class="place">{{ coordinates(studio.location) }}</span>
            </button>
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>

<style scoped>
.demo {
  container-type: inline-size;
  color: light-dark(#0e0e0e, #f1ece3);
}

.layout {
  max-width: 720px;
  margin: 0 auto;
  padding: 24px 0 48px;
}

.globe {
  width: min(100%, 600px);
  margin: 0 auto;
}

.caption {
  margin-top: 24px;
  padding: 0 20px;
}

.title {
  max-width: 11em;
  margin: 0 0 24px;
  font-size: clamp(28px, 6cqi, 40px);
  font-weight: 500;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.studio {
  display: grid;
  grid-template-columns: 1fr 1.4fr auto;
  align-items: baseline;
  width: 100%;
  padding: 13px 0;
  border: 0;
  border-top: 1px solid light-dark(#0e0e0e26, #f1ece326);
  font: inherit;
  font-size: 15px;
  line-height: 1.3;
  text-align: left;
  color: inherit;
  background: none;
  cursor: pointer;
}

.team,
.place {
  color: light-dark(#655f55, #a39c91);
}

.place {
  font-variant-numeric: tabular-nums;
}

.studio:hover .city,
.studio:focus-visible .city {
  color: light-dark(#c4400f, #ff5b2e);
}

.studio:focus-visible {
  outline: 2px solid light-dark(#c4400f, #ff5b2e);
  outline-offset: -2px;
}

@container (max-width: 520px) {
  .studio {
    grid-template-columns: 1fr auto;
  }

  .team {
    grid-row: 2;
  }
}
</style>
