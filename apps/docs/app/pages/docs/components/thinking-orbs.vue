<script setup lang="ts">
import { ORB_STATES, ThinkingOrb } from '@remco/thinking-orbs'
import type { DocsPropRow } from '~/types/docs'

definePageMeta({ layout: 'docs' })

useSeoMeta({
  title: 'Thinking Orbs | remco/ui',
  description: 'An animated particle-sphere "thinking" indicator for Vue 3 — 13 states, pure Canvas 2D, no WebGL, no dependencies beyond Vue.',
})

const tabs = ['Preview', 'Install & Usage', 'Props', 'Playground']
const activeTab = ref(tabs[0]!)

const installCode = 'npm install @remco/thinking-orbs'
const usageCode = `<script setup lang="ts">
import { ThinkingOrb } from '@remco/thinking-orbs'
</` + `script>

<template>
  <ThinkingOrb state="searching" :size="64" />
</template>`

const propRows: DocsPropRow[] = [
  { name: 'state', type: 'OrbState', default: "'working'", description: 'Which of the 13 states to draw.' },
  { name: 'size', type: 'number', default: '64', description: 'Logical (CSS pixel) size of the square canvas.' },
  { name: 'speed', type: 'number', default: '1', description: "Multiplies the mode's base rotation speed." },
  { name: 'color', type: 'string | null', default: 'null', description: 'CSS colour (#rrggbb or rgb()/rgba()). null draws plain grayscale.' },
  { name: 'theme', type: "'auto' | 'light' | 'dark'", default: "'auto'", description: "'auto' follows the OS/browser colour scheme." },
  { name: 'dotDensity', type: 'number', default: '1', description: 'Multiplies dot/segment counts.' },
  { name: 'dotSize', type: 'number', default: '1', description: 'Multiplies dot radius and line width.' },
  { name: 'paused', type: 'boolean', default: 'false', description: 'Freezes the animation on its current frame.' },
  { name: 'modeOptions', type: 'OrbModeOptions', description: 'Advanced per-mode overrides — see the package README.' },
  { name: 'label', type: 'string', description: 'Overrides the default aria-label. Pass \'\' to omit it for decorative use.' },
]
</script>

<template>
  <div class="docs-content">
    <p class="docs-eyebrow">Component</p>
    <h1>Thinking Orbs</h1>
    <p class="docs-lead">
      An animated particle-sphere "thinking" indicator — 13 states, pure Canvas 2D, no WebGL, no
      dependencies beyond Vue.
    </p>

    <NuxtDocsTabs v-model="activeTab" :tabs="tabs" />

    <section v-if="activeTab === 'Preview'" class="docs-orb-grid">
      <div v-for="orbState in ORB_STATES" :key="orbState" class="docs-orb-grid-item">
        <!-- The docs are always dark, so don't let the orb follow the OS theme. -->
        <ThinkingOrb :state="orbState" :size="56" theme="dark" />
        <span>{{ orbState }}</span>
      </div>
    </section>

    <section v-else-if="activeTab === 'Install & Usage'">
      <h2>Install</h2>
      <NuxtDocsCodeBlock :code="installCode" label="Terminal" />
      <h2>Usage</h2>
      <NuxtDocsCodeBlock :code="usageCode" label="app.vue" />
    </section>

    <section v-else-if="activeTab === 'Props'">
      <NuxtDocsPropsTable :rows="propRows" />
    </section>

    <section v-else-if="activeTab === 'Playground'">
      <NuxtDocsOrbPlayground />
    </section>
  </div>
</template>
