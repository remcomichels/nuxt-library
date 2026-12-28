<script setup lang="ts">
import { covers } from '../_shared/demoCovers'
import RingGallery from './RingGallery.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The name of the gallery in a variant. */
  title?: string
}>()
</script>

<template>
  <div class="demo">
    <RingGallery class="gallery" :images="covers" v-bind="settings" :label="title ?? 'Record covers on a ring'" />
  </div>
</template>

<style scoped>
.demo {
  container-type: inline-size;
  background: light-dark(#f1f2ee, #08080a);
}

/* As high as fits its own width, not that of the screen: a variant can be small on a large screen. */
.gallery {
  --remco-gallery-height: clamp(280px, 58cqw, 600px);
}
</style>
