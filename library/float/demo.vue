<script setup lang="ts">
import { computed } from 'vue'
import Float from './Float.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{ settings?: Record<string, unknown> }>()

// Every object gets its own seed, so no two of them move together.
const seed = computed(() => Number(props.settings?.seed ?? 1))
</script>

<template>
  <div class="scene">
    <div class="stage">
      <Float v-bind="settings" :seed="seed" class="sun-place">
        <div class="sun" />
      </Float>
      <p class="words">Nothing<br>here is <em>still</em></p>
      <Float v-bind="settings" :seed="seed + 1" class="ring-place">
        <svg class="ring" viewBox="0 0 100 100" aria-hidden="true">
          <ellipse cx="50" cy="50" rx="46" ry="17" transform="rotate(-24 50 50)" />
        </svg>
      </Float>
      <Float v-bind="settings" :seed="seed + 2" class="pebble-place">
        <div class="pebble" />
      </Float>
      <Float v-bind="settings" :seed="seed + 3" class="glass-place">
        <div class="glass" />
      </Float>
      <Float v-bind="settings" :seed="seed + 4" class="dot-place">
        <div class="dot" />
      </Float>
    </div>
  </div>
</template>

<style scoped>
.scene {
  container-type: inline-size;
}

.stage {
  position: relative;
  height: clamp(370px, 75cqw, 520px);
  overflow: hidden;
}

.words {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  margin: 0;
  font-size: clamp(52px, 15cqw, 104px);
  font-weight: 500;
  line-height: 0.95;
  letter-spacing: -0.055em;
  text-align: center;
}

.words em {
  font-family: Georgia, 'Times New Roman', serif;
  font-weight: 400;
}

.sun-place { position: absolute; top: 13%; left: 12%; }
.ring-place { position: absolute; top: 5%; right: 5%; }
.pebble-place { position: absolute; right: 13%; bottom: 13%; }
.glass-place { position: absolute; bottom: 17%; left: 19%; }
.dot-place { position: absolute; top: 24%; right: 21%; }

.sun {
  width: clamp(130px, 30cqw, 210px);
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 26%, #ffc58a, #f0602a 34%, #b92a10 70%, #4d1109);
}

.ring {
  display: block;
  width: clamp(130px, 32cqw, 220px);
  overflow: visible;
  fill: none;
  stroke: #d9f26b;
  stroke-width: 1.4;
}

.dot {
  width: clamp(26px, 6cqw, 42px);
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(circle at 34% 28%, #fbffe2, #d9f26b 45%, #6f8420);
}

.pebble {
  width: clamp(84px, 19cqw, 132px);
  aspect-ratio: 1.35;
  border-radius: 58% 42% 48% 52% / 55% 48% 52% 45%;
  background: radial-gradient(circle at 34% 22%, #fffdf4, #cfd2c8 48%, #6d7169 88%);
}

.glass {
  width: clamp(96px, 22cqw, 154px);
  height: clamp(38px, 8.5cqw, 60px);
  border: 1px solid rgb(214 238 255 / 0.7);
  border-radius: 99px;
  background: linear-gradient(120deg, rgb(160 214 255 / 0.75), rgb(160 214 255 / 0.12) 48%, rgb(160 214 255 / 0.5));
  transform: rotate(-14deg);
}
</style>
