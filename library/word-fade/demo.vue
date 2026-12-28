<script setup lang="ts">
import WordFade from './WordFade.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The first sentence of a variant. */
  title?: string
}>()
</script>

<template>
  <div class="demo">
    <WordFade v-if="title" class="text" :start="60" :end="50" v-bind="settings">
      {{ title }} Then you scroll, and word after word <em>finds its place</em>.
      Go back up and it all slips away again, as if nobody has read it yet.
    </WordFade>
    <WordFade v-else class="text" :start="45" :end="45" v-bind="settings">
      We believe a website should feel like a good conversation. It gives you
      <em>time to listen</em>, it never raises its voice, and every sentence
      arrives at exactly the moment you are ready for it. So we start with the
      words. We read them aloud, cross out half, and read them again. Only then
      do we draw, because a page that knows what it wants to say needs
      <em>very little else</em>. A calm line, a good picture, some room to
      breathe. And when you have read the last word, you should know what to do
      next, without anyone having to shout it.
    </WordFade>
  </div>
</template>

<style scoped>
.demo {
  container-type: inline-size;
  padding: 24px 0;
}

.text {
  margin: 0;
  font-size: clamp(1.75rem, 7.6cqi, 3.5rem);
  font-weight: 500;
  line-height: 1.15;
  letter-spacing: -0.035em;
  text-wrap: pretty;
}

.text em {
  font-family: Georgia, 'Times New Roman', serif;
  font-weight: 400;
  color: light-dark(#4b7300, #d8ff7a);
}
</style>
