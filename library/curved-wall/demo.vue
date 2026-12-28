<script setup lang="ts">
import { covers } from '../_shared/demoCovers'
import CurvedWall from './CurvedWall.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The name of the gallery in a variant. */
  title?: string
}>()
</script>

<template>
  <CurvedWall class="gallery" :images="covers" v-bind="settings" :label="title ?? 'Wall of record covers'" />
</template>

<style scoped>
.gallery {
  --remco-gallery-height: clamp(360px, 62vw, 560px);
}
</style>
