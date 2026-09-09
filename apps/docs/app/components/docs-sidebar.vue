<template>
  <aside class="docs-sidebar" :class="{ 'is-open': sidebarOpen }">
    <nav class="docs-sidebar-nav" aria-label="Documentation">
      <div v-for="group in DOCS_NAV" :key="group.title" class="docs-sidebar-group">
        <p class="docs-sidebar-heading">{{ group.title }}</p>

        <NuxtLink
          v-for="link in group.links"
          :key="link.to"
          :to="link.to"
          class="docs-sidebar-link"
          :class="{ 'is-active': route.path === link.to }"
          @click="sidebarOpen = false"
        >
          {{ link.label }}
        </NuxtLink>

        <template v-if="group.title === 'Components'">
          <span v-for="name in DOCS_NAV_SOON" :key="name" class="docs-sidebar-link is-soon">
            {{ name }}
            <em>Soon</em>
          </span>
        </template>
      </div>
    </nav>
  </aside>
  <div class="docs-backdrop" :class="{ 'is-visible': sidebarOpen }" @click="sidebarOpen = false" />
</template>

<script setup lang="ts">
const route = useRoute()
const sidebarOpen = useState('docsSidebarOpen', () => false)
</script>
