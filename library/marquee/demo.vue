<script setup lang="ts">
import { computed } from 'vue'
import Marquee from './Marquee.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{ settings?: Record<string, unknown> }>()

const words = ['Identity', 'Motion', 'Type', 'Code']
const tiles = [
  { name: 'Halde', year: '2026', background: 'radial-gradient(circle at 70% 120%, #ff5b2e 0 45%, #2a0f0a 46%)' },
  { name: 'Noord', year: '2026', background: 'linear-gradient(160deg, #b9c7d6 0 50%, #22384f 50%)' },
  { name: 'Oker', year: '2025', background: 'radial-gradient(circle at 30% 50%, #171307 0 24%, #e0b040 25%)' },
  { name: 'Varen', year: '2025', background: 'repeating-linear-gradient(115deg, #1c4a35 0 14px, #8fc79a 14px 28px)' },
  { name: 'Lila', year: '2024', background: 'conic-gradient(from 90deg at 50% 100%, #cdb9f0, #3b2a63 50%, #cdb9f0)' },
]

// The second row runs the other way.
const opposite = computed(() => (props.settings?.direction === 'right' ? 'left' : 'right'))
</script>

<template>
  <div class="demo">
    <Marquee v-bind="settings" class="words">
      <template v-for="word in words" :key="word">
        <span>{{ word }}</span>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path d="M50 0 58 42 100 50 58 58 50 100 42 58 0 50 42 42Z" />
        </svg>
      </template>
    </Marquee>

    <Marquee v-bind="settings" :direction="opposite" class="tiles">
      <figure v-for="tile in tiles" :key="tile.name">
        <div :style="{ background: tile.background }" />
        <figcaption>{{ tile.name }} <span>{{ tile.year }}</span></figcaption>
      </figure>
    </Marquee>
  </div>
</template>

<style scoped>
.demo {
  display: grid;
  gap: 2.5rem;
  padding-block: 3rem;
}

.words {
  --remco-marquee-gap: clamp(1rem, 3vw, 2rem);
  font-size: clamp(4rem, 12vw, 8rem);
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.05em;
}

.words svg {
  width: 0.5em;
  fill: #ff5b2e;
}

.tiles {
  --remco-marquee-gap: 1rem;
}

figure {
  margin: 0;
}

figure div {
  width: clamp(9rem, 26vw, 13rem);
  aspect-ratio: 4 / 3;
  border-radius: 4px;
}

figcaption {
  display: flex;
  justify-content: space-between;
  margin-top: 0.6rem;
  font-size: 0.875rem;
}

figcaption span {
  opacity: 0.6;
}
</style>
