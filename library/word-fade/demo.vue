<script setup lang="ts">
import WordFade from './WordFade.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()
</script>

<template>
  <div class="demo">
    <span class="hint" aria-hidden="true" />
    <WordFade class="text" v-bind="settings">
      We believe a website should feel like a good conversation. It gives you
      <em>time to listen</em>, it never raises its voice, and every sentence
      arrives at exactly the moment you are ready for it.
    </WordFade>
  </div>
</template>

<style scoped>
.demo {
  position: relative;
  container-type: inline-size;
  padding: 75vh 0 60vh;
}

/* A quiet line that leads the eye down to the text. */
.hint {
  position: absolute;
  top: 12vh;
  left: 0;
  width: 1px;
  height: 52vh;
  background: linear-gradient(transparent, #f1f2ee80);
}

.text {
  margin: 0;
  font-size: clamp(2rem, 8.5cqi, 3.75rem);
  font-weight: 500;
  line-height: 1.12;
  letter-spacing: -0.035em;
  text-wrap: pretty;
}

.text em {
  font-family: Georgia, 'Times New Roman', serif;
  font-weight: 400;
  color: #d8ff7a;
}
</style>
