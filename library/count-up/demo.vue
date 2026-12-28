<script setup lang="ts">
import { computed, ref } from 'vue'
import CountUp from './CountUp.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** What a variant counts. */
  title?: string
}>()

const YEARS = [
  { year: 2024, rides: 164, speed: 26.4, climbed: 98200 },
  { year: 2025, rides: 211, speed: 28.1, climbed: 142650 },
  { year: 2026, rides: 187, speed: 29.7, climbed: 121300 },
]
const selected = ref(2026)
const stats = computed(() => YEARS.find(({ year }) => year === selected.value) ?? YEARS[0]!)
</script>

<template>
  <div class="demo" :class="{ 'is-single': title }">
    <p class="total">
      <CountUp :value="48260" v-bind="settings" />
    </p>
    <p class="label">
      {{ title ?? 'kilometres cycled together' }}
    </p>

    <div v-if="!title" class="years" role="group" aria-label="Year">
      <button
        v-for="{ year } in YEARS" :key="year" type="button"
        :aria-pressed="year === selected" @click="selected = year"
      >
        {{ year }}
      </button>
    </div>

    <dl v-if="!title" class="stats">
      <div>
        <dt>Rides</dt>
        <dd><CountUp :value="stats.rides" /></dd>
      </div>
      <div>
        <dt>Average km/h</dt>
        <dd><CountUp :value="stats.speed" :decimals="1" /></dd>
      </div>
      <div>
        <dt>Climbed</dt>
        <dd><CountUp :value="stats.climbed" suffix=" m" /></dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.demo {
  container-type: inline-size;
  max-width: 700px;
  margin: 0 auto;
  padding: 48px 20px;
  box-sizing: border-box;
}

.is-single {
  max-width: none;
  padding: 40px 0;
}

.total {
  margin: 0;
  font-size: 19cqi;
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.05em;
}

.label {
  margin: 12px 0 0;
  color: light-dark(#5c5e58, #a3a59d);
}

.years {
  display: flex;
  gap: 24px;
  margin-top: 64px;
}

.years button {
  padding: 8px 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: light-dark(#5c5e58, #a3a59d);
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.years button:hover {
  color: light-dark(#0e0e0e, #f1f2ee);
}

.years button[aria-pressed='true'] {
  border-color: light-dark(#5f8a00, #d5f268);
  color: light-dark(#0e0e0e, #f1f2ee);
}

.years button:focus-visible {
  outline: 2px solid light-dark(#5f8a00, #d5f268);
  outline-offset: 4px;
}

.stats {
  display: grid;
  grid-template-columns: 1fr 1fr 1.4fr;
  gap: 24px;
  margin: 0;
  padding-top: 24px;
  border-top: 1px solid light-dark(#c9cbc4, #33352f);
}

.stats dt {
  color: light-dark(#5c5e58, #a3a59d);
  font-size: 15px;
}

.stats dd {
  margin: 4px 0 0;
  font-size: 36px;
  line-height: 1.2;
  letter-spacing: -0.03em;
}

@container (max-width: 480px) {
  .stats {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .stats > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 8px 0;
  }

  .stats dd {
    margin: 0;
    font-size: 28px;
    text-align: right;
  }
}
</style>
