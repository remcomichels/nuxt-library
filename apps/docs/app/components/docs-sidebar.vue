<template>
  <aside class="docs-sidebar" :class="{ 'is-open': sidebarOpen }">
    <!--
      data-lenis-prevent: Lenis hijacks wheel/touch scrolling for the whole
      page. Without this, scrolling over the sidebar scrolls the page instead
      of this nav's own overflow.
    -->
    <nav class="docs-sidebar-nav" data-lenis-prevent aria-label="Documentation">
      <div v-for="group in groups" :key="group.title" class="docs-sidebar-group">
        <p class="docs-sidebar-heading">{{ group.title }}</p>
        <NuxtLink
          v-for="link in group.links"
          :key="link.to"
          :to="link.to"
          class="docs-sidebar-link"
          active-class="is-active"
          @click="sidebarOpen = false"
        >
          {{ link.label }}
          <em v-if="'isNew' in link">New</em>
        </NuxtLink>
        <span v-for="label in group.planned" :key="label" class="docs-sidebar-link is-soon">
          {{ label }}
          <em>Soon</em>
        </span>
      </div>
    </nav>
    <div class="docs-sidebar-fade" aria-hidden="true" />
  </aside>
  <div class="docs-backdrop" :class="{ 'is-visible': sidebarOpen }" @click="sidebarOpen = false" />
</template>

<script setup lang="ts">
const sidebarOpen = useState('docsSidebarOpen', () => false)

const groups = [
  { title: 'Getting Started', links: DOCS_GUIDES, planned: [] },
  ...componentNav(LIBRARY.map(({ name, meta }) => ({ name, title: meta.title, category: meta.category, isNew: meta.new })), DOCS_PLANNED),
]
</script>
