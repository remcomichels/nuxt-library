<script setup lang="ts">
definePageMeta({ layout: 'docs' })

useSeoMeta({
  title: 'Installation | remco/ui',
  description: 'Set up the remco command once, then add any component to a Nuxt website.',
})

const setupCode = `cd path/to/nuxt-library
npm install
npm link`
const addCode = `cd path/to/my-website
remco list
remco add marquee`
const filesCode = `my-website/
  app/components/remco/
    marquee/Marquee.vue
    _shared/useRaf.ts`
const viteCode = `<script setup lang="ts">
import Marquee from '@/components/remco/marquee/Marquee.vue'
</` + `script>`
</script>

<template>
  <div class="docs-content">
    <p class="docs-eyebrow">Getting Started</p>
    <h1>Installation</h1>
    <p class="docs-lead">
      Set up the <code>remco</code> command once per computer. A website itself needs no setup.
    </p>

    <h2>Once per computer</h2>
    <p>This makes the command available in every folder:</p>
    <NuxtDocsCodeBlock :code="setupCode" label="Terminal" />

    <h2>In a website</h2>
    <p>Go to the root of the website, see what there is, and add what you need:</p>
    <NuxtDocsCodeBlock :code="addCode" label="Terminal" />
    <p>The component is now part of your website, with the small helpers it uses:</p>
    <NuxtDocsCodeBlock :code="filesCode" label="Result" />
    <p>If a component needs a package such as GSAP, the command installs it too.</p>

    <h2>Getting a newer version</h2>
    <p>
      Run the same command again. If your copy differs from the library, it lists the files and
      changes nothing. Add <code>--force</code> to replace them. That also replaces your own edits,
      so commit your work first.
    </p>

    <h2>Without Nuxt</h2>
    <p>The components work in any Vue 3 project. Import them yourself:</p>
    <NuxtDocsCodeBlock :code="viteCode" label="App.vue" />
  </div>
</template>
