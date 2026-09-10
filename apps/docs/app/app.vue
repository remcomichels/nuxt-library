<script setup lang="ts">
// Initialize before any child component mounts so reveal animations wait for the intro.
// Persists as `true` across SPA navigations so subsequent pages animate immediately.
useState('introComplete', () => false)

// Intro plays once on first load (sets introComplete) and reads its overlay
// from the markup below. usePageTransition has no overlay of its own anymore
// (removed project-wide) — it only re-fires the reveal-composables' signal
// on route change; see its own file for why that's still needed.
useIntro()
usePageTransition()
</script>

<template>
	<!-- Accessibility: skip-to-content link (visible on focus) + screen-reader route announcer -->
	<a class="skip-link" href="#main">Skip to content</a>
	<NuxtRouteAnnouncer />
	<!-- First-load intro overlay — server-rendered so it covers from first paint -->
	<div class="intro" />
	<NuxtLayout />
</template>
