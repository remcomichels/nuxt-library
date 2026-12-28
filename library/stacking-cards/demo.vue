<script setup lang="ts">
import StackingCards from './StackingCards.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()

const seasons = [
  { name: 'Thaw', months: 'March and April', text: 'First light on the water, and the ice lets go.', paper: '#cbbfe6', ink: '#1f1838', shape: '#ffb38a' },
  { name: 'Spring', months: 'May', text: 'Everything turns green in a single week.', paper: '#cfe3b4', ink: '#1d2a14', shape: '#ff7a4d' },
  { name: 'Summer', months: 'June to August', text: 'Long evenings that never get fully dark.', paper: '#ffc94a', ink: '#33220a', shape: '#e8432e' },
  { name: 'Autumn', months: 'September and October', text: 'The hills turn copper, one valley at a time.', paper: '#e2683c', ink: '#2b0f08', shape: '#ffd9a0' },
  { name: 'First frost', months: 'November', text: 'Clear nights, and grass that cracks underfoot.', paper: '#8fc4bd', ink: '#0d2b2b', shape: '#fdf3d0' },
  { name: 'Winter', months: 'December to February', text: 'Quiet snow, a low sun and long blue shadows.', paper: '#b9d3ea', ink: '#0f2236', shape: '#f7fafc' },
]
</script>

<template>
  <StackingCards v-bind="settings">
    <article
      v-for="(season, index) in seasons"
      :key="season.name"
      class="card"
      :style="{ '--paper': season.paper, '--ink': season.ink, '--shape': season.shape }"
    >
      <svg class="art" viewBox="0 0 700 460" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle class="sun" :cx="520 - index * 30" :cy="150 + index * 28" r="92" fill="var(--shape)" />
        <path d="M0 330 C120 250 230 270 340 320 S580 370 700 270 V460 H0Z" fill="var(--ink)" opacity=".22" />
        <path d="M0 390 C150 330 260 400 400 375 S610 330 700 360 V460 H0Z" fill="var(--ink)" opacity=".5" />
        <path d="M0 425 C180 395 330 445 480 415 S640 400 700 415 V460 H0Z" fill="var(--ink)" />
      </svg>
      <p class="months">{{ season.months }}</p>
      <h3 class="name">{{ season.name }}</h3>
      <p class="text">{{ season.text }}</p>
    </article>
  </StackingCards>
</template>

<style scoped>
.card {
  position: relative;
  container-type: inline-size;
  /* A little lower on a low screen, so the pile fits below a heading. */
  height: clamp(300px, calc(100svh - 430px), 460px);
  padding: 28px 32px;
  overflow: hidden;
  border-radius: 24px;
  background: var(--paper);
  color: var(--ink);
}

.art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.months,
.name,
.text {
  position: relative;
  margin: 0;
}

.months {
  font-size: 15px;
}

.name {
  margin-top: 20px;
  font-size: clamp(52px, 14vw, 96px);
  font-weight: 600;
  line-height: 0.95;
  letter-spacing: -0.045em;
}

.text {
  max-width: 15em;
  margin-top: 16px;
  font-size: 18px;
  line-height: 1.4;
}

/* In a narrow column the sun sets behind the hills, clear of the text. */
@container (max-width: 520px) {
  .sun {
    cx: 435px;
    cy: 300px;
    r: 64px;
  }
}
</style>
