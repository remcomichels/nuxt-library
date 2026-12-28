<script setup lang="ts">
import GooeyTabs from './GooeyTabs.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant. The tabs speak for themselves, so it isn't shown. */
  title?: string
}>()

const items = ['Work', 'Studio', 'Journal', 'Contact'].map(label => ({ label }))
</script>

<template>
  <div class="stage">
    <GooeyTabs :items="items" v-bind="settings" />
  </div>
</template>

<style scoped>
.stage {
  --remco-gooey-fill: light-dark(#fff, #3a3a37);

  display: grid;
  place-items: center;
  min-height: 300px;
  border-radius: 16px;
  background: light-dark(rgb(14 14 14 / 4%), rgb(241 242 238 / 4%));
  font-size: clamp(14px, 3.6vw, 18px);
}

/* A thin line and small dots need more contrast than a large shape. */
.stage:has(.is-line, .is-dots) {
  --remco-gooey-fill: light-dark(#0e0e0e, #f1f2ee);
}
</style>
