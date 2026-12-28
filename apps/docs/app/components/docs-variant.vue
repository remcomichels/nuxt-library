<template>
  <li :id="anchor('variant', variant.name)" ref="card" class="docs-variant">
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

const props = defineProps<{ item: LibraryItem, variant: LibraryVariant }>()
defineEmits<{ adjust: [] }>()

const card = useTemplateRef<HTMLElement>('card')
const near = ref(false)
const plays = ref(0)
const canReplay = props.item.meta.settings.some(setting => setting.name === 'duration')
const { copied, copy } = useCopy(() => usageSnippet(props.item.name, props.item.meta, props.variant.settings))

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
