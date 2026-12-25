<script setup lang="ts">
import { ORB_STATES } from './engine'
import ThinkingOrb from './ThinkingOrb.vue'

defineProps<{ settings?: Record<string, unknown> }>()
</script>

<template>
  <div v-if="settings" class="single">
    <!-- The docs are always dark, so "auto" means dark here. -->
    <ThinkingOrb v-bind="settings" :theme="settings.theme === 'light' ? 'light' : 'dark'" />
  </div>
  <ul v-else class="grid">
    <li v-for="state in ORB_STATES" :key="state">
      <ThinkingOrb :state="state" :size="56" theme="dark" label="" />
      {{ state }}
    </li>
  </ul>
</template>

<style scoped>
.single {
  display: grid;
  place-items: center;
  min-height: 260px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.grid li {
  display: grid;
  justify-items: center;
  gap: 12px;
  margin: 0;
  padding: 24px 12px 16px;
  border-radius: 10px;
  background: rgb(241 242 238 / 4%);
  color: rgb(241 242 238 / 65%);
  font-size: 13px;
  text-transform: capitalize;
}
</style>
