<script setup lang="ts">
definePageMeta({ layout: 'docs' })

useSeoMeta({
  title: 'Introduction | remco/ui',
  description: 'A personal library of Vue components for award-level websites, copied into your project as code you can edit.',
})
</script>

<template>
  <div class="docs-content">
    <p class="docs-eyebrow">Getting Started</p>
    <h1>Introduction</h1>
    <p class="docs-lead">
      {{ LIBRARY.length }} components for websites that need to stand out. You copy one into your
      project and it is yours: change a setting, or change the code.
    </p>

    <h2>How it works</h2>
    <ol>
      <li>Find a component in the menu and try its settings in the Playground tab.</li>
      <li>Run its command in your website, such as <code>remco add marquee</code>.</li>
      <li>Use it in a page: <code>&lt;RemcoMarquee&gt;</code>. Nuxt finds it by itself.</li>
    </ol>

    <h2>Adjusting a component</h2>
    <ul>
      <li><strong>Settings</strong> for the most common changes, such as speed or direction.</li>
      <li><strong>CSS variables</strong> for sizes and colours, for the whole site or one element.</li>
      <li><strong>The code</strong> for everything else. Your copy only affects that website.</li>
    </ul>

    <h2>Adding to the library</h2>
    <p>
      Run <code>npm run new my-effect</code> in the library. That creates one folder with the
      component, a demo and its description. This site builds the page and the menu from that folder.
    </p>
  </div>
</template>
