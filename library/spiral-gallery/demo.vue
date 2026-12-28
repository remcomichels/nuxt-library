<script setup lang="ts">
import { covers } from '../_shared/demoCovers'
import SpiralGallery from './SpiralGallery.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The name of the gallery in a variant. */
  title?: string
}>()
</script>

<template>
  <SpiralGallery class="gallery" :images="covers" v-bind="settings" :label="title ?? 'Record covers on a spiral'" />
</template>

<style scoped>
.gallery {
  --remco-gallery-height: clamp(400px, 64vw, 640px);
}
</style>
