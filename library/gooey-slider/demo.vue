<script setup lang="ts">
import GooeySlider from './GooeySlider.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant. The slider speaks for itself, so it isn't shown. */
  title?: string
}>()
</script>

<template>
  <div class="stage">
    <div class="slider">
      <GooeySlider label="Volume" v-bind="settings" />
    </div>
  </div>
</template>

<style scoped>
.stage {
  --remco-gooey-fill: light-dark(#b9bab3, #4a4a46);

  display: grid;
  place-items: center;
  min-height: 300px;
  border-radius: 16px;
  background: light-dark(rgb(14 14 14 / 4%), rgb(241 242 238 / 4%));
}

.slider {
  width: min(360px, 78%);
}
</style>
