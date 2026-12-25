<script setup lang="ts">
definePageMeta({ layout: 'docs' })

useSeoMeta({
  title: 'Accessibility | remco/ui',
  description: 'How the components handle reduced motion, screen readers, and pages without JavaScript.',
})
</script>

<template>
  <div class="docs-content">
    <p class="docs-eyebrow">Getting Started</p>
    <h1>Accessibility</h1>
    <p class="docs-lead">Every component follows the same rules, so there is nothing extra to set up.</p>

    <h2>Reduced motion</h2>
    <p>
      Some visitors ask their computer for less motion. They see the same content, without the
      movement. To test it on a Mac: System Settings, Accessibility, Motion, Reduce motion.
    </p>

    <h2>Screen readers</h2>
    <p>
      Text that is split into words or letters is still read as normal text. Copies that only exist
      for the effect are hidden from screen readers.
    </p>

    <h2>Without JavaScript</h2>
    <p>
      The content is in the page from the start. If a script fails, visitors miss the effect but not
      the text or images.
    </p>

    <h2>Out of sight</h2>
    <p>Components stop working when they are off-screen, which saves battery and keeps scrolling smooth.</p>
  </div>
</template>
