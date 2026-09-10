<template>
  <aside class="docs-sidebar" :class="{ 'is-open': sidebarOpen }">
    <!--
      data-lenis-prevent: Lenis (app/plugins/lenis.client.ts) hijacks wheel/
      touch scrolling for the whole page by default — without this,
      scrolling over the sidebar scrolls .docs-main instead of this nav's
      own overflow-y:auto. This is Lenis' own documented escape hatch for
      nested scroll containers (see the [data-lenis-prevent] rule in
      _general.less).
    -->
    <nav class="docs-sidebar-nav" data-lenis-prevent aria-label="Documentation">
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
            <div v-if="item.children?.length" class="docs-sidebar-category">
              <p class="docs-sidebar-subheading" :title="item.from && `from ${item.from}`">
                {{ item.label }}
              </p>
              <span
                v-for="child in item.children"
                :key="child.label"
                class="docs-sidebar-link is-soon"
                :title="child.from && `from ${child.from}`"
              >
                {{ child.label }}
                <em>Soon</em>
              </span>
            </div>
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
    <div class="docs-sidebar-fade" aria-hidden="true" />
  </aside>
  <div class="docs-backdrop" :class="{ 'is-visible': sidebarOpen }" @click="sidebarOpen = false" />
</template>

<script setup lang="ts">
const route = useRoute()
const sidebarOpen = useState('docsSidebarOpen', () => false)
</script>
