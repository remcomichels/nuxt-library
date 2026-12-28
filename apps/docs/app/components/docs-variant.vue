<template>
  <li v-if="wide" :id="anchor('variant', variant.name)" ref="card" class="docs-variant is-wide">
    <div class="docs-variant-bar">
      <h3>{{ variant.name }}</h3>
      <button v-if="canReplay" type="button" class="docs-button" :aria-label="`Replay ${variant.name}`" @click="plays++">Replay</button>
      <button type="button" class="docs-button" :aria-label="`Adjust ${variant.name} in the playground`" @click="$emit('adjust')">Adjust</button>
    </div>
    <div class="docs-variant-stage">
      <div v-if="near" class="docs-demo"><component :is="item.demo" :key="plays" :settings="variant.settings" :title="variant.title" /></div>
    </div>
    <NuxtDocsCodeBlock :code="tagSnippet(item.name, meta, variant.settings, half ? 34 : undefined)" label="app.vue" />
  </li>
  <li v-else :id="anchor('variant', variant.name)" ref="card" class="docs-variant">
    <div class="docs-variant-stage">
      <!-- Waits until the card is near: a page full of live examples would load slowly. -->
      <div v-if="near" class="docs-demo"><component :is="item.demo" :key="plays" :settings="variant.settings" :title="variant.title" /></div>
    </div>
    <div class="docs-variant-bar">
      <h3>{{ variant.name }}</h3>
      <button v-if="canReplay" type="button" class="docs-button" :aria-label="`Replay ${variant.name}`" @click="plays++">Replay</button>
      <button type="button" class="docs-button" :aria-label="`Adjust ${variant.name} in the playground`" @click="$emit('adjust')">Adjust</button>
      <button type="button" class="docs-button" :aria-label="`Copy the code of ${variant.name}`" @click="copy">{{ copied ? 'Copied' : 'Copy' }}</button>
    </div>
  </li>
</template>

<script setup lang="ts">
import type { LibraryVariant } from '~/types/library'
import type { LibraryItem } from '~/utils/library'

const props = defineProps<{
  item: LibraryItem
  variant: LibraryVariant
  /** The full width of the page with its code below it, instead of a card. */
  wide?: boolean
  /** Next to another one, so the code gets shorter lines. */
  half?: boolean
}>()
defineEmits<{ adjust: [] }>()

const meta = { ...props.item.meta, slot: props.variant.slot ?? props.item.meta.slot }
const card = useTemplateRef<HTMLElement>('card')
const near = ref(false)
const plays = ref(0)
// Only what plays by itself. A toast or a menu has a duration too, but waits for a click.
const has = (name: string) => props.item.meta.settings.some(setting => setting.name === name)
const canReplay = has('duration') && (has('start') || props.item.name === 'intro')
const { copied, copy } = useCopy(() => usageSnippet(props.item.name, meta, props.variant.settings))

let observer: IntersectionObserver | undefined
onMounted(() => {
  observer = new IntersectionObserver((entries) => {
    if (!entries.some(entry => entry.isIntersecting)) return
    near.value = true
    observer?.disconnect()
  }, { rootMargin: '400px' })
  if (card.value) observer.observe(card.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>
