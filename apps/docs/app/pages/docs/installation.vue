<script setup lang="ts">
definePageMeta({ layout: 'docs' })

useSeoMeta({
  title: 'Installation | remco/ui',
  description: 'How to install and use components from the library — one npm install per package, Vue 3 as the only peer dependency.',
})

const installCode = 'npm install @remco/thinking-orbs'
const usageCode = `<script setup lang="ts">
import { ThinkingOrb } from '@remco/thinking-orbs'
</` + `script>

<template>
  <ThinkingOrb state="searching" :size="64" />
</template>`
</script>

<template>
  <div class="docs-content">
    <p class="docs-eyebrow">Getting Started</p>
    <h1>Installation</h1>
    <p class="docs-lead">
      Every component is its own npm package — install only the ones you use.
    </p>

    <h2>Requirements</h2>
    <ul>
      <li>Vue 3.3 or later</li>
      <li>npm (this repo's own tooling; the packages themselves work with any package manager)</li>
    </ul>

    <h2>Install a package</h2>
    <p>Pick a component and install it directly — for example, Thinking Orbs:</p>
    <NuxtDocsCodeBlock :code="installCode" label="Terminal" />

    <h2>Use it</h2>
    <p>Import the component and drop it in a template like any other Vue component:</p>
    <NuxtDocsCodeBlock :code="usageCode" label="app.vue" />

    <h2>That's it</h2>
    <p>
      No global CSS to import, no build-tool plugin to configure — <code>vue</code> is the only
      peer dependency. See <NuxtLink to="/docs/components/thinking-orbs">Thinking Orbs</NuxtLink>
      for the full prop reference and a live playground.
    </p>
  </div>
</template>
