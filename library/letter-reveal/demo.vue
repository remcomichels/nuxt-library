<script setup lang="ts">
import LetterReveal from './LetterReveal.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()
</script>

<template>
  <div class="demo" :class="{ 'is-single': title }">
    <LetterReveal class="statement" v-bind="settings">
      <template v-if="title">{{ title }}</template>
      <template v-else>Quiet type, <em>slowly</em> coming into focus</template>
    </LetterReveal>
    <LetterReveal v-if="!title" class="note" v-bind="settings" tag="p">
      Each letter arrives just after the last, like a lens finding its subject.
    </LetterReveal>
  </div>
</template>

<style scoped>
.demo {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2rem;
  max-width: 700px;
  min-height: 460px;
  margin-inline: auto;
  padding: 3rem 1.5rem;
  box-sizing: border-box;
}

.is-single {
  max-width: none;
  min-height: 320px;
  padding-inline: 0;
}

.statement {
  margin: 0;
  font-size: clamp(2.75rem, 11vw, 5rem);
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.045em;
  text-wrap: balance;
}

.statement em {
  font-family: Georgia, 'Times New Roman', serif;
  font-weight: 400;
}

.note {
  max-width: 24em;
  margin: 0;
  color: light-dark(#5c5e58, #a3a59f);
  font-size: 1.125rem;
  line-height: 1.5;
}
</style>
