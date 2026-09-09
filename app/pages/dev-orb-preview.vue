<template>
  <div style="display:flex;flex-wrap:wrap;gap:24px;padding:120px 40px 40px;background:#111;min-height:100vh;">
    <div v-for="s in states" :key="s" style="display:flex;flex-direction:column;align-items:center;gap:8px;color:#eee;font-family:sans-serif;font-size:12px;">
      <NuxtThinkingOrb :state="s" :size="160" theme="dark" />
      <span>{{ s }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
const states = ORB_STATES
</script>
