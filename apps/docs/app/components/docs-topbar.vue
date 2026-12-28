<template>
  <header class="docs-topbar">
    <div class="docs-topbar-inner">
      <button
        type="button"
        class="docs-topbar-menu-btn"
        aria-label="Toggle navigation"
        :aria-expanded="sidebarOpen"
        @click="sidebarOpen = !sidebarOpen"
      >
        <Icon name="mdi:menu" />
      </button>

      <NuxtLink to="/docs/introduction" class="docs-topbar-brand">
        remco<span>/ui</span>
      </NuxtLink>

      <nav class="docs-topbar-nav" aria-label="Primary">
        <NuxtLink to="/docs/introduction" class="docs-topbar-link">Docs</NuxtLink>
        <NuxtLink
          :to="`/docs/components/${LIBRARY[0]?.name}`"
          class="docs-topbar-link"
          :class="{ 'router-link-active': route.path.startsWith('/docs/components/') }"
        >
          Components
        </NuxtLink>
      </nav>

      <div class="docs-topbar-actions">
        <NuxtDocsSearch />
        <a
          href="https://github.com/remcomichels/nuxt-library"
          target="_blank"
          rel="noopener noreferrer"
          class="docs-topbar-icon-btn"
          aria-label="View source on GitHub"
        >
          <Icon name="mdi:github" />
        </a>
        <button
          type="button"
          class="docs-topbar-icon-btn"
          aria-label="Settings"
          aria-disabled="true"
          title="Settings — coming soon"
        >
          <Icon name="mdi:cog-outline" />
        </button>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
// Shared with docs-sidebar.vue — same key, so the hamburger and the sidebar's
// own close actions (link click, backdrop click) stay in sync without props.
const route = useRoute()
const sidebarOpen = useState('docsSidebarOpen', () => false)
</script>
