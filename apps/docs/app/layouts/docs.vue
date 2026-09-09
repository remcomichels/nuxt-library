<template>
  <div class="docs-shell">
    <NuxtDocsTopbar />
    <div class="docs-body">
      <NuxtDocsSidebar />
      <main id="main" class="docs-main" tabindex="-1">
        <div class="docs-main-inner">
          <NuxtPage />
        </div>
      </main>
    </div>
  </div>
</template>
