<script setup lang="ts">
import LineReveal from './LineReveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant. */
  title?: string
}>()
</script>

<template>
  <div class="demo" :class="{ 'is-single': title }">
    <LineReveal tag="h2" class="demo__title" v-bind="settings">
      <template v-if="title">{{ title }}</template>
      <template v-else>Every good story begins <em>slowly,</em> line by line</template>
    </LineReveal>
    <LineReveal class="demo__text" v-bind="settings">
      Light slips under the door before the day has a name. A chair, a cup, a
      half-open window: things appear one after the other, quietly, as if
      somebody is still busy arranging the room.
    </LineReveal>
  </div>
</template>

<style scoped>
.demo {
  display: grid;
  gap: 40px;
  padding: 72px 24px;
}

.is-single {
  padding: 40px 0;
}

.demo__title {
  margin: 0;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: clamp(42px, 11vw, 80px);
  font-weight: 400;
  line-height: 1.02;
  letter-spacing: -0.03em;
  text-wrap: balance;
}

.demo__title em {
  color: light-dark(#4b7300, #d9ff6a);
}

.demo__text {
  max-width: 30em;
  margin: 0;
  font-size: 18px;
  line-height: 1.6;
  opacity: 0.72;
}
</style>
