<script setup lang="ts">
import WordReveal from './WordReveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()
</script>

<template>
  <div class="demo">
    <section class="demo__part">
      <WordReveal class="demo__large" tag="h2" v-bind="settings">
        <template v-if="title">{{ title }}</template>
        <template v-else>Good work takes its time, and then it <em>looks effortless.</em></template>
      </WordReveal>
    </section>
    <section class="demo__part">
      <WordReveal class="demo__small" :stagger="0.05" v-bind="settings">
        We draw it, build it, and take away whatever is not needed. What is left
        should feel quiet, clear and exactly right for the people who use it.
      </WordReveal>
    </section>
    <section v-if="!title" class="demo__part">
      <WordReveal class="demo__large" tag="h2" :stagger="0.15" v-bind="settings">
        One word <em>after the other.</em>
      </WordReveal>
    </section>
  </div>
</template>

<style scoped>
.demo {
  container-type: inline-size;
}

.demo__part {
  padding: 56px 0;
}

.demo__large {
  margin: 0;
  font-size: clamp(2.5rem, 12cqw, 5.25rem);
  font-weight: 500;
  line-height: 1.02;
  letter-spacing: -0.045em;
  text-wrap: balance;
}

.demo__large em {
  color: light-dark(#4f6b42, #a9b8a0);
  font-family: Georgia, 'Times New Roman', serif;
  font-weight: 400;
}

.demo__small {
  max-width: 34ch;
  margin: 0;
  color: light-dark(#4e504a, #b9bbb3);
  font-size: clamp(1.25rem, 4cqw, 1.75rem);
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: -0.015em;
}
</style>
