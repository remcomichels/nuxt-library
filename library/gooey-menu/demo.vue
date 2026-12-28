<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import GooeyMenu from './GooeyMenu.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant. The menu speaks for itself, so it isn't shown. */
  title?: string
}>()

const items = [
  { label: 'New file', icon: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5' },
  { label: 'Add a photo', icon: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15 9h.01' },
  { label: 'New folder', icon: 'M3 6h6l2 2h10v11H3z' },
  { label: 'Write', icon: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3' },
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
  <div ref="stage" class="stage" :class="`to-${settings?.layout === 'line' || Number(settings?.spread ?? 160) < 300 ? settings?.direction ?? 'up' : 'middle'}`">
    <GooeyMenu :items="items" label="Add something" v-bind="settings" v-model:open="open" />
  </div>
</template>

<style scoped>
.stage {
  box-sizing: border-box;
  display: grid;
  place-items: center;
  min-height: 380px;
  border-radius: 16px;
  background: light-dark(rgb(14 14 14 / 4%), rgb(241 242 238 / 4%));
}

/* The menu opens away from the edge. */
.to-up {
  padding-top: 130px;
}

.to-down {
  padding-bottom: 130px;
}

.to-right {
  justify-items: start;
  padding-left: max(16px, 50% - 170px);
}

.to-left {
  justify-items: end;
  padding-right: max(16px, 50% - 170px);
}
</style>
