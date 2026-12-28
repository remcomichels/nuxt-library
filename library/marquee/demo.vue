<script setup lang="ts">
import { computed } from 'vue'
import Marquee from './Marquee.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant. Every look gets a scene that suits it, so the name isn't shown. */
  title?: string
}>()

const words = ['Identity', 'Motion', 'Type', 'Code']
const tiles = [
  { name: 'Halde', year: '2026', background: 'radial-gradient(circle at 70% 120%, #ff5b2e 0 45%, #2a0f0a 46%)' },
  { name: 'Noord', year: '2026', background: 'linear-gradient(160deg, #b9c7d6 0 50%, #22384f 50%)' },
  { name: 'Oker', year: '2025', background: 'radial-gradient(circle at 30% 50%, #171307 0 24%, #e0b040 25%)' },
  { name: 'Varen', year: '2025', background: 'repeating-linear-gradient(115deg, #1c4a35 0 14px, #8fc79a 14px 28px)' },
  { name: 'Lila', year: '2024', background: 'conic-gradient(from 90deg at 50% 100%, #cdb9f0, #3b2a63 50%, #cdb9f0)' },
]
const quotes = [
  ['They asked better questions than we did.', 'Ines Moreau'],
  ['The site feels like walking into the shop.', 'Joost Verhey'],
  ['Our phone has not been quiet since.', 'Marta Vidal'],
  ['Eleven weeks, no surprises, one very good launch.', 'Sem Aalders'],
  ['Even my father understands what we do now.', 'Noor Haddad'],
  ['Fast, odd and exactly right.', 'Ingrid Moe'],
]
const logos = [
  ['Halden', 'M4 20V4h5v6h6V4h5v16h-5v-6H9v6z'],
  ['Orbit', 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8z'],
  ['Kite', 'M12 1l9 9-9 13L3 10z'],
  ['Moss & Co', 'M2 12a5 5 0 0 1 10 0 5 5 0 0 1 10 0v8H2z'],
  ['Tern', 'M1 6c6 0 9 3 11 8 2-5 5-8 11-8-4 3-6 8-8 13H9C7 14 5 9 1 6z'],
]

const opposites: Record<string, 'left' | 'right' | 'up' | 'down'> = { left: 'right', right: 'left', up: 'down', down: 'up' }
const direction = computed(() => String(props.settings?.direction ?? 'left'))
// The second row runs the other way.
const opposite = computed(() => opposites[direction.value] ?? 'right')
const scene = computed(() => {
  if (direction.value === 'up' || direction.value === 'down') return 'quotes'
  if (!props.title) return 'both'
  if (props.settings?.tilt) return 'ribbons'
  if (props.settings?.fade) return 'logos'
  return props.settings?.draggable ? 'tiles' : 'words'
})
</script>

<template>
  <div v-if="scene === 'quotes'" class="stage quotes">
    <Marquee v-for="column in 2" :key="column" v-bind="settings" :direction="column === 1 ? (direction as 'up') : opposite">
      <blockquote v-for="[text, name] in column === 1 ? quotes.slice(0, 3) : quotes.slice(3)" :key="name">
        <p>{{ text }}</p>
        <footer>{{ name }}</footer>
      </blockquote>
    </Marquee>
  </div>

  <div v-else-if="scene === 'logos'" class="stage low">
    <Marquee v-bind="settings" class="logos">
      <span v-for="[name, path] in logos" :key="name" class="logo">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="path" /></svg>{{ name }}
      </span>
    </Marquee>
  </div>

  <div v-else-if="scene === 'ribbons'" class="stage ribbons">
    <Marquee v-bind="settings" class="ribbon back" :direction="opposite" :tilt="-Number(settings?.tilt)">
      <span v-for="word in ['Open all night', 'Bring a friend', 'Doors at nine']" :key="word">{{ word }}</span>
    </Marquee>
    <Marquee v-bind="settings" class="ribbon">
      <span v-for="word in ['Summer sale', 'Last weekend', 'Everything must go']" :key="word">{{ word }}</span>
    </Marquee>
  </div>

  <div v-else class="demo" :class="{ stage: scene !== 'both' }">
    <Marquee v-if="scene !== 'tiles'" v-bind="settings" class="words">
      <template v-for="word in words" :key="word">
        <span>{{ word }}</span>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path d="M50 0 58 42 100 50 58 58 50 100 42 58 0 50 42 42Z" />
        </svg>
      </template>
    </Marquee>

    <Marquee v-if="scene !== 'words'" v-bind="settings" :direction="scene === 'both' ? opposite : (direction as 'left')" class="tiles">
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

.stage {
  box-sizing: border-box;
  display: grid;
  align-content: center;
  min-height: 380px;
  overflow: clip;
  border-radius: 16px;
  background: light-dark(rgb(14 14 14 / 4%), rgb(241 242 238 / 4%));
}

.stage.low {
  min-height: 260px;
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

.quotes {
  --remco-marquee-gap: 14px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: stretch;
  gap: 14px;
  height: 460px;
  padding-inline: clamp(12px, 5vw, 56px);
}

blockquote {
  margin: 0;
  padding: clamp(16px, 3vw, 26px);
  border-radius: 14px;
  background: light-dark(rgb(14 14 14 / 7%), rgb(241 242 238 / 7%));
}

blockquote p {
  margin: 0 0 14px;
  font-size: clamp(16px, 2.4vw, 21px);
  line-height: 1.3;
  text-wrap: pretty;
}

blockquote footer {
  text-align: left;
  font-size: 14px;
  opacity: 0.6;
}

.logos {
  --remco-marquee-gap: clamp(40px, 7vw, 80px);
}

.logo {
  display: flex;
  gap: 12px;
  align-items: center;
  font-size: clamp(22px, 3.4vw, 30px);
  font-weight: 600;
  letter-spacing: -0.03em;
  opacity: 0.8;
}

.logo svg {
  width: 1.1em;
  fill: currentcolor;
}

.ribbons > * {
  grid-area: 1 / 1;
}

.ribbon {
  --remco-marquee-gap: 48px;
  padding-block: 16px;
  background: #ff5b2e;
  color: #17130f;
  font-size: clamp(24px, 4.4vw, 40px);
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.03em;
}

.ribbon.back {
  background: light-dark(#17130f, #f1f2ee);
  color: light-dark(#f1f2ee, #17130f);
}
</style>
