<script setup lang="ts">
import { computed } from 'vue'
import ThinkingOrb from './ThinkingOrb.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The text next to the orb. */
  title?: string
}>()

// The docs are always dark, so "auto" means dark here.
const theme = computed(() => props.settings?.theme === 'light' ? 'light' : 'dark')
const size = computed(() => Number(props.settings?.size ?? 88))
const text = computed(() => props.title ?? (props.settings ? '' : 'Working on it…'))
</script>

<template>
  <div class="stage" :class="{ 'is-light': theme === 'light', 'is-small': size < 40 }">
    <!-- The text already says what is going on, so the orb needs no label of its own. -->
    <p v-if="text" class="pill" :style="{ '--size': `${size}px` }">
      <ThinkingOrb v-bind="settings" :size="size" :theme="theme" label="" />
      <span class="text">{{ text }}</span>
    </p>
    <ThinkingOrb v-else v-bind="settings" :theme="theme" />
  </div>
</template>

<style scoped>
.stage {
  display: grid;
  place-items: center;
  min-height: 340px;
  border-radius: 16px;
  background: rgb(241 242 238 / 4%);
  color: #f1f2ee;
}

.stage.is-small {
  min-height: 220px;
}

.stage.is-light {
  background: #f1f2ee;
  color: #14141a;
}

/* Everything grows with the orb. */
.pill {
  display: flex;
  gap: calc(var(--size) * 0.2 + 4px);
  align-items: center;
  margin: 0;
  padding: calc(var(--size) * 0.12 + 5px);
  padding-right: calc(var(--size) * 0.4 + 10px);
  border: 1px solid color-mix(in srgb, currentcolor 9%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, currentcolor 4%, transparent);
  font-size: calc(var(--size) * 0.16 + 10px);
  line-height: 1.2;
  white-space: nowrap;
}

/* A light that passes over the text. */
.text {
  background: linear-gradient(100deg, color-mix(in srgb, currentcolor 45%, transparent) 40%, currentcolor 50%, color-mix(in srgb, currentcolor 45%, transparent) 60%) 100% 0 / 250% 100%;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

@media (prefers-reduced-motion: no-preference) {
  .text {
    animation: shine 2.4s linear infinite;
  }
}

@keyframes shine {
  to {
    background-position: 0% 0;
  }
}
</style>
