<template>
  <DialogRoot v-model:open="open">
    <DialogTrigger class="docs-search-trigger" aria-label="Search" aria-keyshortcuts="Meta+K Control+K">
      <Icon name="mdi:magnify" />
      <span>Search</span>
      <kbd><span>{{ modifier }}</span><span>K</span></kbd>
    </DialogTrigger>

    <DialogPortal to=".docs-shell">
      <DialogOverlay class="docs-search-overlay" />
      <DialogContent class="docs-search" :aria-describedby="undefined" @close-auto-focus="keepFocus">
        <VisuallyHidden as-child><DialogTitle>Search the library</DialogTitle></VisuallyHidden>
        <ListboxRoot ref="listbox" highlight-on-hover class="docs-search-box">
          <div class="docs-search-field">
            <Icon name="mdi:magnify" />
            <ListboxFilter v-model="query" auto-focus placeholder="Search components, variants and settings" aria-label="Search" autocomplete="off" spellcheck="false" />
            <DialogClose class="docs-search-close">Esc</DialogClose>
          </div>

          <!-- data-lenis-prevent: otherwise the wheel scrolls the page behind this window. -->
          <ListboxContent ref="results" class="docs-search-results" data-lenis-prevent>
            <ListboxGroup v-for="group in groups" :key="group.title" class="docs-search-group">
              <ListboxGroupLabel class="docs-search-heading">{{ group.title }}</ListboxGroupLabel>
              <ListboxItem v-for="entry in group.entries" :key="entry.to" :value="entry.to" class="docs-search-item" @select.prevent="go(entry.to)">
                <template v-for="(part, index) in entry.path" :key="index">
                  <Icon v-if="index > 0" name="mdi:chevron-right" />
                  <span>{{ part }}</span>
                </template>
                <small v-if="query.trim() && entry.note">{{ entry.note }}</small>
              </ListboxItem>
            </ListboxGroup>
            <p v-if="groups.length === 0" class="docs-search-empty">Nothing found for “{{ query.trim() }}”. Try a component, such as Gauge, or a setting, such as curve.</p>
          </ListboxContent>

          <p class="docs-search-foot"><kbd>↵</kbd> Go to page <kbd>↑</kbd><kbd>↓</kbd> Choose</p>
        </ListboxRoot>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import {
  DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle, DialogTrigger,
  ListboxContent, ListboxFilter, ListboxGroup, ListboxGroupLabel, ListboxItem, ListboxRoot, VisuallyHidden,
} from 'reka-ui'
import type { SearchGroup } from '~/utils/search'

const entries = searchEntries(DOCS_GUIDES, LIBRARY)
// Before you type: every page, in the order of the menu.
const pages = entries.filter(entry => entry.path.length === 1)
const everything: SearchGroup[] = [...new Set(pages.map(entry => entry.note ?? entry.group))]
  .map(title => ({ title, entries: pages.filter(entry => (entry.note ?? entry.group) === title) }))

const open = ref(false)
const query = ref('')
const modifier = ref('⌘')
const groups = computed(() => query.value.trim() ? search(entries, query.value) : everything)

const results = useTemplateRef<ComponentPublicInstance>('results')
watch(query, () => { (results.value?.$el as HTMLElement | undefined)?.scrollTo(0, 0) })

// The component page scrolls to a variant or setting when this changes.
const jump = useState('docsJump', () => 0)
let gone = false

async function go(to: string) {
  gone = true
  open.value = false
  await navigateTo(to)
  jump.value++
}

/** After choosing a page the focus goes there, and not back to the search button. */
function keepFocus(event: Event) {
  if (gone) event.preventDefault()
}

const listbox = useTemplateRef<{ highlightFirstItem: () => void }>('listbox')
const { $lenis } = useNuxtApp()
watch(open, async (isOpen) => {
  // Lenis would still scroll the page behind this window.
  if (isOpen) $lenis?.stop()
  else $lenis?.start()
  if (!isOpen) return
  gone = false
  query.value = ''
  // So Enter works at once, also before typing.
  await nextTick()
  requestAnimationFrame(() => listbox.value?.highlightFirstItem())
})

function onKeydown(event: KeyboardEvent) {
  if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
  event.preventDefault()
  open.value = !open.value
}

onMounted(() => {
  if (!/Mac|iPhone|iPad/.test(navigator.userAgent)) modifier.value = 'Ctrl'
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  $lenis?.start()
})
</script>
