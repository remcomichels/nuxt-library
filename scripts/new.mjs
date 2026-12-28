// npm run new <name> — start a library item.
import { existsSync, mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pascalCase } from './items.mjs'

export function createItem(root, name) {
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name ?? '')) throw new Error('Use a lowercase name with dashes, such as tilt-card')
  // Nuxt would call gallery-3d <RemcoGallery3dGallery3d>, because it splits names differently there.
  if (/-\d/.test(name)) throw new Error('A part of the name can\'t start with a number: use gallery3d, not gallery-3d')
  const dir = join(root, name)
  if (existsSync(dir)) throw new Error(`${name} already exists`)
  const component = pascalCase(name)

  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'meta.json'), `${JSON.stringify({
    title: name.charAt(0).toUpperCase() + name.slice(1).replaceAll('-', ' '),
    category: '', description: '', howItWorks: '', useWhen: '',
    dependencies: {}, shared: [], slot: 'Your content', settings: [], cssVariables: [],
  }, null, 2)}\n`)
  writeFileSync(join(dir, `${component}.vue`), `<script setup lang="ts">
// Import everything you use, also from 'vue': websites may not auto-import it.
</script>

<template>
  <div class="remco-${name}">
    <slot />
  </div>
</template>

<style scoped>
.remco-${name} {
  display: block;
}
</style>
`)
  writeFileSync(join(dir, 'demo.vue'), `<script setup lang="ts">
import ${component} from './${component}.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{ settings?: Record<string, unknown> }>()
</script>

<template>
  <${component} v-bind="settings">
    Your content
  </${component}>
</template>
`)
  return dir
}

if (import.meta.main) {
  try {
    console.log(`✓ created ${createItem(join(import.meta.dirname, '../library'), process.argv[2])}`)
    // A docs site that is already running only sees the new folder when this file changes.
    utimesSync(join(import.meta.dirname, '../apps/docs/app/utils/library.ts'), new Date(), new Date())
    console.log('  Fill in meta.json, then run: npm run check')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
