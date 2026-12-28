<script setup lang="ts">
import ScrollProgress from './ScrollProgress.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a short text for a variant. */
  title?: string
}>()

const MINUTES = 4
const timeLeft = (progress: number) => {
  // The small margin stops 2.001 from counting as 3 minutes.
  const minutes = Math.ceil((1 - progress) * MINUTES - 0.05)
  return minutes > 0 ? `${minutes} min left` : 'Finished'
}

// Depth lines around an island, each ring a little wider and less round.
const rings = Array.from({ length: 13 }, (_, ring) => {
  const points = Array.from({ length: 73 }, (_, step) => {
    const angle = step / 72 * Math.PI * 2
    const radius = 14 + ring * 17 + Math.sin(angle * 3 + ring * 0.25) * (3 + ring * 1.5) + Math.cos(angle * 2 - 1) * (2 + ring * 2)
    return `${(380 + Math.cos(angle) * radius * 1.7).toFixed(1)} ${(150 + Math.sin(angle) * radius).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
})
</script>

<template>
  <!-- A small screen of its own: the transform keeps the bar inside it. -->
  <div v-if="title" class="screen">
    <ScrollProgress v-bind="settings" class="demo">
      <div class="page">
        <h2>{{ title }}</h2>
        <p class="intro">
          Keep scrolling. This card is one piece of content, and it counts as read when it has
          passed the middle of your screen.
        </p>
        <p>
          Before sonar, sailors measured the ocean one point at a time. They dropped a weight,
          counted the knots, and wrote down a number. Near the coast this took a minute. In open
          water it took most of a day.
        </p>
        <p>
          Then ships began to listen. A sound sent down comes back, and the time it takes gives
          the depth. The flat, quiet plain that people had imagined turned out to have mountains.
        </p>
      </div>
    </ScrollProgress>
  </div>
  <ScrollProgress v-else v-slot="{ progress }" v-bind="settings" class="demo">
    <article>
      <h2>The map of the sea floor was drawn with a rope</h2>
      <p class="intro">
        Before sonar, sailors measured the ocean one point at a time. They dropped a weight,
        counted the knots, and wrote down a number.
      </p>

      <svg class="chart" viewBox="0 0 700 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path v-for="(ring, index) in rings" :key="index" :d="ring" :opacity="1 - index * 0.065" />
      </svg>

      <p>
        The tool was simple: a lead weight on a long line, with a bit of soft wax pressed into the
        bottom. When the weight touched the ground, sand or shells stuck to the wax. One throw told
        the crew two things, how deep the water was and what lay underneath.
      </p>
      <p>
        Near the coast this took a minute. In open water it took most of a day. The line could run
        for kilometres, and its own weight kept pulling after the lead had landed. Nobody on deck
        could feel the difference.
      </p>
      <h3>Joining the dots</h3>
      <p>
        A chart needs more than numbers. Someone had to decide what happened between them. The
        mapmaker drew a line through every point of the same depth, then another, and slowly a
        slope appeared. Most of that slope was a careful guess.
      </p>
      <blockquote>Every line on the chart is a promise about water nobody has measured.</blockquote>
      <p>
        Good mapmakers were honest about this. Where the measurements were close together, the
        lines were solid. Where they were far apart, the lines were dotted, or simply stopped. An
        empty area did not mean flat ground. It meant that nobody had looked.
      </p>
      <h3>What the echo changed</h3>
      <p>
        Then ships began to listen. A sound sent down comes back, and the time it takes gives the
        depth. A measurement that once cost a day now took seconds, and the ship did not even have
        to stop. The flat, quiet plain that people had imagined turned out to have mountains.
      </p>
      <p>
        The rope did not disappear at once. For years, crews still threw the lead near harbours,
        partly from habit and partly from trust. A number on a dial is quick. Wax with sand in it
        is something you can hold.
      </p>

      <div class="status" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="9" pathLength="1" stroke-dasharray="1" :stroke-dashoffset="1 - progress" />
        </svg>
        <span class="percent" data-percent>{{ Math.round(progress * 100) }}%</span>
        <span class="left">{{ timeLeft(progress) }}</span>
      </div>
    </article>
  </ScrollProgress>
</template>

<style scoped>
.demo {
  --remco-scroll-progress-color: light-dark(#c4400f, #ff7a4d);
  --remco-scroll-progress-track: light-dark(rgb(14 14 14 / 0.12), rgb(241 242 238 / 0.12));
  --remco-scroll-progress-size: 4px;
}

.screen {
  overflow: hidden;
  border-radius: 1rem;
  background: light-dark(#fafaf8, #171815);
  transform: translateZ(0);
}

.screen .demo {
  --remco-scroll-progress-size: 6px;
  --remco-scroll-progress-corner: 72px;
}

.page {
  box-sizing: border-box;
  min-height: 460px;
  padding: clamp(2rem, 7vw, 3.5rem) clamp(1.75rem, 7vw, 3.5rem) 8rem;
  font-size: 1.0625rem;
  line-height: 1.65;
  color: light-dark(#3f413c, #c9cbc4);
}

.page p {
  max-width: 34rem;
}

article {
  --space: clamp(1.25rem, 6vw, 3rem);
  max-width: 44rem;
  box-sizing: border-box;
  margin: 0 auto;
  padding: var(--space) var(--space) 0;
  border-radius: 1rem;
  background: light-dark(#fafaf8, #171815);
  font-size: 1.0625rem;
  line-height: 1.65;
  color: light-dark(#3f413c, #c9cbc4);
}

.status {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin: 3rem calc(var(--space) * -1) 0;
  padding: 0.9rem var(--space);
  border-top: 1px solid light-dark(rgb(14 14 14 / 0.1), rgb(241 242 238 / 0.1));
  border-radius: 0 0 1rem 1rem;
  background: light-dark(#fafaf8, #171815);
  font-size: 0.875rem;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}

.status svg {
  width: 1.5rem;
  fill: none;
  stroke: light-dark(rgb(14 14 14 / 0.15), rgb(241 242 238 / 0.15));
  stroke-width: 3;
  transform: rotate(-90deg);
}

.status circle + circle {
  stroke: light-dark(#c4400f, #ff7a4d);
}

.percent {
  color: light-dark(#0e0e0e, #f1f2ee);
}

.left {
  margin-left: auto;
}

h2 {
  margin: 0;
  font-size: clamp(2rem, 7vw, 3.25rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.03em;
  color: light-dark(#0e0e0e, #f1f2ee);
  text-wrap: balance;
}

h3 {
  margin: 3rem 0 0;
  font-size: 1.375rem;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.01em;
  color: light-dark(#0e0e0e, #f1f2ee);
}

p {
  margin: 1.25rem 0 0;
}

h3 + p {
  margin-top: 0.75rem;
}

.intro {
  font-size: 1.25rem;
  line-height: 1.5;
  color: light-dark(#0e0e0e, #f1f2ee);
}

.chart {
  display: block;
  width: 100%;
  height: clamp(12rem, 40vw, 17rem);
  margin: 2.5rem 0;
  border-radius: 0.75rem;
  background: light-dark(#e3ebe6, #16211f);
  fill: none;
  stroke: light-dark(#2f7a64, #7fb8a6);
}

blockquote {
  margin: 2.5rem 0;
  font-size: 1.625rem;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: light-dark(#c4400f, #ff7a4d);
  text-wrap: balance;
}
</style>
