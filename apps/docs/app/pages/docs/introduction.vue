<script setup lang="ts">
definePageMeta({ layout: 'docs' })

useSeoMeta({
  title: 'Introduction | remco/ui',
  description: 'A component library for Vue 3 — each component ships as its own independently-installable npm package, with previews, install snippets, props, and a live playground.',
})
</script>

<template>
  <div class="docs-content">
    <p class="docs-eyebrow">Getting Started</p>
    <h1>Introduction</h1>
    <p class="docs-lead">
      A small Vue 3 component library — animated orbs, and more on the way (gooey, sliders,
      charts). Each one ships as its own npm package, so installing one never pulls in another.
    </p>

    <h2>Why separate packages?</h2>
    <p>
      Most component libraries make you install everything to use one thing. Here, every
      component family lives under its own scoped package —
      <code>@remco/thinking-orbs</code>, and eventually <code>@remco/gooey</code>,
      <code>@remco/sliders</code>, and so on. <code>npm install @remco/thinking-orbs</code> pulls
      in exactly that component's code and nothing else from this library — only
      <code>vue</code> itself as a peer dependency.
    </p>

    <h2>What's inside</h2>
    <ul>
      <li><NuxtLink to="/docs/components/thinking-orbs">Thinking Orbs</NuxtLink> — an animated particle-sphere "thinking" indicator, 13 states, pure Canvas 2D.</li>
      <li>Gooey, Sliders, Charts — planned, not built yet.</li>
    </ul>

    <h2>Built for Vue 3</h2>
    <p>
      Every component is a plain Vue 3 component (or composable) — no SFC compiler required to
      consume it, no CSS to import, just <code>vue</code> as a peer dependency. See
      <NuxtLink to="/docs/installation">Installation</NuxtLink> to get started, or jump straight
      to <NuxtLink to="/docs/components/thinking-orbs">Thinking Orbs</NuxtLink>.
    </p>
  </div>
</template>
