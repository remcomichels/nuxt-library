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

        <div v-if="group.title === 'Components'" class="docs-sidebar-planned">
          <template v-for="item in DOCS_NAV_PLANNED" :key="item.label">
            <details v-if="item.children?.length" class="docs-sidebar-details">
              <summary class="docs-sidebar-summary" :title="item.from && `from ${item.from}`">
                <span class="docs-sidebar-link is-soon">
                  {{ item.label }}
                  <span class="docs-sidebar-summary-trailing">
                    <em>Soon</em>
                    <Icon name="mdi:chevron-right" class="docs-sidebar-chevron" />
                  </span>
                </span>
              </summary>
              <span
                v-for="child in item.children"
                :key="child.label"
                class="docs-sidebar-link is-child"
                :title="child.from && `from ${child.from}`"
              >
                {{ child.label }}
              </span>
            </details>
            <span
              v-else
              class="docs-sidebar-link is-soon"
              :title="item.from && `from ${item.from}`"
            >
              {{ item.label }}
              <em>Soon</em>
            </span>
          </template>
        </div>
      </div>
    </nav>
  </aside>
  <div class="docs-backdrop" :class="{ 'is-visible': sidebarOpen }" @click="sidebarOpen = false" />
</template>

<script setup lang="ts">
const route = useRoute()
const sidebarOpen = useState('docsSidebarOpen', () => false)
</script>
