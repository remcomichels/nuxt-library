<template>
  <div class="docs-orb-playground">
    <div class="docs-orb-playground-preview">
      <ThinkingOrb
        :state="state"
        :size="size"
        :speed="speed"
        :dot-density="dotDensity"
        :dot-size="dotSize"
        :paused="paused"
        :color="color || null"
        theme="dark"
      />
    </div>

    <div class="docs-orb-playground-controls">
      <label class="docs-orb-playground-field">
        <span>State</span>
        <select v-model="state">
          <option v-for="s in ORB_STATES" :key="s" :value="s">{{ s }}</option>
        </select>
      </label>

      <label class="docs-orb-playground-field">
        <span>Size — {{ size }}px</span>
        <input v-model.number="size" type="range" min="16" max="200" step="1">
      </label>

      <label class="docs-orb-playground-field">
        <span>Speed — {{ speed }}×</span>
        <input v-model.number="speed" type="range" min="0.25" max="3" step="0.25">
      </label>

      <label class="docs-orb-playground-field">
        <span>Dot density — {{ dotDensity }}×</span>
        <input v-model.number="dotDensity" type="range" min="0.25" max="3" step="0.25">
      </label>

      <label class="docs-orb-playground-field">
        <span>Dot size — {{ dotSize }}×</span>
        <input v-model.number="dotSize" type="range" min="0.25" max="3" step="0.25">
      </label>

      <label class="docs-orb-playground-field">
        <span>Color</span>
        <div class="docs-orb-playground-color-row">
          <input
            type="color"
            :value="color || '#f1f2ee'"
            @input="color = ($event.target as HTMLInputElement).value"
          >
          <button type="button" @click="color = ''">Grayscale</button>
        </div>
      </label>

      <label class="docs-orb-playground-field docs-orb-playground-field-checkbox">
        <input v-model="paused" type="checkbox">
        <span>Paused</span>
      </label>
    </div>

    <NuxtDocsCodeBlock :code="usageCode" label="app.vue" />
  </div>
</template>

<script setup lang="ts">
import { ORB_STATES, type OrbState, ThinkingOrb } from '@remco/thinking-orbs'

const state = ref<OrbState>('working')
const size = ref(96)
const speed = ref(1)
const dotDensity = ref(1)
const dotSize = ref(1)
const paused = ref(false)
const color = ref('')

const usageCode = computed(() => {
  const attrs = [`state="${state.value}"`]
  if (size.value !== 64) attrs.push(`:size="${size.value}"`)
  if (speed.value !== 1) attrs.push(`:speed="${speed.value}"`)
  if (dotDensity.value !== 1) attrs.push(`:dot-density="${dotDensity.value}"`)
  if (dotSize.value !== 1) attrs.push(`:dot-size="${dotSize.value}"`)
  if (paused.value) attrs.push('paused')
  if (color.value) attrs.push(`color="${color.value}"`)
  return `<ThinkingOrb ${attrs.join(' ')} />`
})
</script>
