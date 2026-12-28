<script setup lang="ts">
import BlinkingSquares from './BlinkingSquares.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()
</script>

<template>
  <BlinkingSquares class="hero" v-bind="settings">
    <div class="content">
      <p class="brand">Northline</p>
      <h2 class="title">{{ title ?? 'Someone is always up.' }}</h2>
      <p class="text">We keep the power on in 1.4 million homes, for the bakers, the nurses and the new parents.</p>
      <a class="link" href="#tonight">See the city tonight</a>
    </div>
  </BlinkingSquares>
</template>

<style scoped>
/* The squares take the text colour of the hero: lit windows at night, and the first sun in light mode. */
.hero {
  container-type: inline-size;
  overflow: hidden;
  border-radius: 20px;
  color: light-dark(#d9641a, #ffc07a);
  background: linear-gradient(light-dark(#dfe7f1, #0b1524), light-dark(#f3ece2, #14233a));
}

/* A soft shadow behind the words keeps them readable. */
.content {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-height: 600px;
  padding: 32px;
  color: light-dark(#14233a, #fff4e4);
  background: radial-gradient(ellipse var(--shadow-width, 80%) 65% at 15% 85%, light-dark(rgb(240 236 229 / 92%), rgb(14 26 44 / 92%)) 35%, light-dark(rgb(240 236 229 / 0%), rgb(14 26 44 / 0%)));
}

.brand {
  margin: 0;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.title {
  max-width: 6.5em;
  margin: auto 0 0;
  font-size: clamp(52px, 13cqi, 116px);
  font-weight: 600;
  line-height: 0.95;
  letter-spacing: -0.045em;
}

.text {
  max-width: 25em;
  margin: 24px 0 28px;
  font-size: 18px;
  line-height: 1.45;
  color: light-dark(#3c4a5e, #d5d9df);
}

.link {
  padding: 13px 20px;
  border-radius: 6px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  color: light-dark(#fff4e4, #14233a);
  background: light-dark(#14233a, #ffc07a);
  text-decoration: none;
}

.link:hover {
  background: light-dark(#26395a, #ffd7a8);
}

.link:focus-visible {
  outline: 2px solid light-dark(#14233a, #fff4e4);
  outline-offset: 3px;
}

/* On a phone the words fill the width, so the shadow does too. */
@container (max-width: 520px) {
  .content {
    --shadow-width: 125%;
  }
}
</style>
