<script setup lang="ts">
import TiltCard from './TiltCard.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()
</script>

<template>
  <div class="stage">
    <TiltCard class="tilt" v-bind="settings">
      <article class="poster">
        <div class="sea" />
        <div class="sun" />
        <p class="date">14 August<br>Zandvoort</p>
        <h3 class="title">{{ title ?? 'Low Tide' }}</h3>
        <a class="link" href="#tickets">Get tickets</a>
      </article>
    </TiltCard>
  </div>
</template>

<style scoped>
.stage {
  display: grid;
  place-items: center;
  padding: 64px 24px;
}

.tilt {
  width: min(100%, 340px);
}

/* No overflow: hidden here: it would flatten the floating layers. */
.poster {
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  aspect-ratio: 3 / 4;
  padding: 24px;
  border-radius: 20px;
  color: #fff3e2;
  background: linear-gradient(#26305f, #a8456b 38%, #f0875a 62%, #141a3a 64%);
  transform-style: preserve-3d;
}

.sea {
  position: absolute;
  inset: 62% 0 0;
  border-radius: 0 0 20px 20px;
  background:
    linear-gradient(transparent, #141a3a 75%),
    repeating-linear-gradient(#d8685a 0 3px, #55305c 3px 11px);
}

.sun {
  position: absolute;
  top: 27%;
  left: 50%;
  width: 52%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: linear-gradient(#ffe3a3, #ff9d5c);
  /* The lower half sinks into the sea in stripes. */
  mask: linear-gradient(#000 62%, transparent 0 66%, #000 0 74%, transparent 0 80%, #000 0 86%, transparent 0 93%, #000 0);
  transform: translateX(-50%) translateZ(30px);
}

.date {
  margin: 0;
  font-size: 15px;
  line-height: 1.35;
  transform: translateZ(20px);
}

.title {
  margin: auto 0 16px;
  font-size: 58px;
  font-weight: 700;
  line-height: 0.95;
  letter-spacing: -0.02em;
  transform: translateZ(55px);
}

.link {
  align-self: flex-start;
  padding: 11px 18px;
  border-radius: 99px;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.2;
  color: #141a3a;
  background: #fff3e2;
  text-decoration: none;
  transform: translateZ(40px);
}

.link:hover {
  background: #ffd9a0;
}

.link:focus-visible {
  outline: 2px solid #fff3e2;
  outline-offset: 3px;
}
</style>
