<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import GooeyList from './GooeyList.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant. The list has a title of its own. */
  title?: string
}>()

const items = [
  { label: 'Brand book', note: 'PDF' },
  { label: 'Photos', note: '32' },
  { label: 'Launch film', note: '0:48' },
]

// Opens by itself the first time you see it, so it is clear what it does.
const stage = useTemplateRef<HTMLElement>('stage')
const open = ref(false)
watch(() => props.settings?.open, value => { open.value = Boolean(value) }, { immediate: true })
let sight: IntersectionObserver | undefined
onMounted(() => {
  if (props.settings && !props.title) return
  sight = new IntersectionObserver((entries) => {
    if (!entries.at(-1)!.isIntersecting) return
    sight?.disconnect()
    open.value = true
  }, { threshold: 0.8 })
  if (stage.value) sight.observe(stage.value)
})
onBeforeUnmount(() => sight?.disconnect())
</script>

<template>
  <div ref="stage" class="stage">
    <div class="list">
      <GooeyList :items="items" title="Spring campaign" note="34 files" v-bind="settings" v-model:open="open" />
    </div>
  </div>
</template>

<style scoped>
/* High enough for the open list, so the page doesn't jump. */
.stage {
  box-sizing: border-box;
  min-height: 420px;
  padding: 60px 16px;
  border-radius: 16px;
  background: light-dark(rgb(14 14 14 / 4%), rgb(241 242 238 / 4%));
}

.list {
  width: min(340px, 100%);
  margin: 0 auto;
}
</style>
