<script setup lang="ts">
definePageMeta({ layout: 'docs' })

useSeoMeta({
  title: 'Accessibility | remco/ui',
  description: 'How components in this library handle ARIA labels, prefers-reduced-motion, and visibility-aware animation.',
})

const labelCode = `<!-- Default: aria-label derived from state, e.g. "Thinking…" -->
<ThinkingOrb state="thinking" />

<!-- Custom label -->
<ThinkingOrb state="thinking" label="Fetching your results…" />

<!-- Decorative — paired with its own visible text -->
<ThinkingOrb state="thinking" label="" />
<span>Thinking…</span>`
</script>

<template>
  <div class="docs-content">
    <p class="docs-eyebrow">Getting Started</p>
    <h1>Accessibility</h1>
    <p class="docs-lead">
      Every component handles labeling, reduced motion, and visibility on its own — there's
      nothing extra to wire up for a baseline-accessible result.
    </p>

    <h2>Labeling</h2>
    <p>
      The canvas renders with <code>role="img"</code> and an <code>aria-label</code> derived from
      the current <code>state</code> (e.g. <code>"thinking"</code> → "Thinking…"). Override it
      with the <code>label</code> prop, or pass an empty string to omit it entirely when the orb
      sits next to its own visible status text.
    </p>
    <NuxtDocsCodeBlock :code="labelCode" label="app.vue" />

    <h2>Reduced motion</h2>
    <p>
      When the OS/browser has <code>prefers-reduced-motion: reduce</code> set, the component
      renders a single still frame instead of animating — the shape stays legible without any
      motion.
    </p>

    <h2>Pauses when not visible</h2>
    <p>
      The animation loop stops automatically while the component is scrolled off-screen or the
      browser tab is hidden, and resumes when it becomes visible again — so it never spends CPU
      animating something nobody can see.
    </p>
  </div>
</template>
