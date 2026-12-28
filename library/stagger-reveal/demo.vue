<script setup lang="ts">
import StaggerReveal from './StaggerReveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const pieces = [
  { time: '21:00', title: 'Glass, slowly', by: 'Ines Marrow, prepared piano', wave: [1, 2, 5, 9, 6, 4, 3, 2, 2, 1, 1, 1] },
  { time: '21:40', title: 'Three rooms for cello', by: 'Tomas Veld', wave: [3, 5, 4, 6, 5, 7, 6, 8, 6, 5, 6, 4] },
  { time: '22:25', title: 'Field notes, Hvalfjord', by: 'Tape, wind and two radios', wave: [2, 1, 3, 1, 1, 7, 2, 1, 4, 1, 2, 1] },
  { time: '23:10', title: 'Lullaby in reverse', by: 'The Oster Quartet', wave: [1, 1, 2, 3, 3, 4, 5, 6, 7, 8, 9, 9] },
  { time: '00:00', title: 'Nothing for ten minutes', by: 'Everyone in the room', wave: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
  { time: '00:10', title: 'Low organ until sunrise', by: 'Maud Achterberg', wave: [7, 8, 7, 9, 8, 8, 9, 7, 8, 9, 8, 7] },
]
</script>

<template>
  <div class="programme" :class="{ 'is-single': title }">
    <h2 v-if="title && settings?.order">{{ title }}</h2>
    <StaggerReveal v-if="!title || !settings?.order" class="opening" :stagger="0.14" v-bind="settings">
      <p class="small">Saturday 14 March, Zuiderkerk</p>
      <h2 v-if="title">{{ title }}</h2>
      <h2 v-else>A night of <em>quiet</em> music</h2>
      <p class="intro">
        Six pieces, one long evening. Bring a blanket, take off your shoes and
        stay for as long as you like. The doors stay open until the birds start.
      </p>
      <p><a href="#seat" @click.prevent>Reserve a place on the floor</a></p>
    </StaggerReveal>

    <StaggerReveal v-if="!title || settings?.order" tag="ol" class="pieces" v-bind="settings">
      <li v-for="{ time, title, by, wave } in pieces" :key="time">
        <time>{{ time }}</time>
        <div>
          <h3>{{ title }}</h3>
          <p>{{ by }}</p>
        </div>
        <svg viewBox="0 0 70 40" aria-hidden="true">
          <path v-for="(height, i) in wave" :key="i" :d="`M${i * 6 + 2} ${20 - height * 1.9}v${height * 3.8}`" />
        </svg>
      </li>
    </StaggerReveal>
  </div>
</template>

<style scoped>
.programme {
  container-type: inline-size;
  display: grid;
  gap: 88px;
  padding: 80px 24px 104px;
}

.is-single {
  gap: 24px;
  padding: 32px 0;
}

.programme :is(h2, h3, p) {
  margin: 0;
}

.small {
  color: light-dark(#a8432a, #f0a58f);
}

h2 {
  max-width: 9ch;
  margin-block: 20px 32px !important;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(52px, 15cqw, 104px);
  font-weight: 400;
  line-height: 0.96;
  letter-spacing: -0.04em;
}

.intro {
  max-width: 30em;
  margin-bottom: 28px !important;
  color: light-dark(#4e504a, #b9bab4);
  text-wrap: pretty;
}

a {
  color: inherit;
  text-underline-offset: 6px;
  text-decoration-thickness: 1px;
}

.pieces {
  margin: 0;
  padding: 0;
  list-style: none;
}

.pieces li {
  display: grid;
  grid-template-columns: 72px 1fr auto;
  align-items: center;
  gap: 16px;
  padding: 22px 0;
  border-top: 1px solid light-dark(#0e0e0e2b, #f1f2ee2b);
}

.pieces li:last-child {
  border-bottom: 1px solid light-dark(#0e0e0e2b, #f1f2ee2b);
}

time {
  align-self: start;
  padding-top: 5px;
  color: light-dark(#a8432a, #f0a58f);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

h3 {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(22px, 4.4cqw, 30px);
  font-weight: 400;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.pieces p {
  margin-top: 4px;
  color: light-dark(#5c5e58, #9b9d96);
  font-size: 15px;
}

svg {
  width: 70px;
  stroke: light-dark(#0e0e0e, #f1f2ee);
  stroke-width: 2;
  stroke-linecap: round;
  opacity: 0.7;
}

@container (width < 480px) {
  .pieces li {
    grid-template-columns: 52px 1fr auto;
    gap: 12px;
  }

  svg {
    width: 44px;
  }
}
</style>
