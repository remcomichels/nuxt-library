<script setup lang="ts">
import Intro from '../../../library/intro/Intro.vue'
</script>

<template>
	<!-- Accessibility: skip-to-content link (visible on focus) + screen-reader route announcer -->
	<a class="skip-link" href="#main">Skip to content</a>
	<NuxtRouteAnnouncer />
	<Intro />
	<NuxtLayout />
</template>
