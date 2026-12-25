import { defineAsyncComponent } from 'vue'
import type { Component } from 'vue'
import type { LibraryMeta } from '~/types/library'

// Every folder in library/ with a meta.json is a docs page and a menu entry.
const metas = import.meta.glob<LibraryMeta>('../../../../library/*/meta.json', { eager: true, import: 'default' })
const demos = import.meta.glob<Component>('../../../../library/*/demo.vue', { import: 'default' })

export interface LibraryItem {
  name: string
  meta: LibraryMeta
  /** Shows the item at its best; pass `settings` to control it. Loaded when rendered. */
  demo: Component
}

export const LIBRARY: LibraryItem[] = Object.entries(metas)
  .flatMap(([path, meta]) => {
    const load = demos[path.replace('meta.json', 'demo.vue')]
    return load ? [{ name: path.split('/').at(-2)!, meta, demo: defineAsyncComponent(load) }] : []
  })
  .sort((a, b) => a.meta.title.localeCompare(b.meta.title))
