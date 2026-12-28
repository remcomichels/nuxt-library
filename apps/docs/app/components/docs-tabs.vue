<template>
  <!-- One slot per tab; Reka handles arrow keys, focus and aria. -->
  <TabsRoot v-model="active">
    <!-- `room` lets the heading stay in view for that many px of scrolling. The margin keeps the page as it was. -->
    <div class="docs-heading" :class="{ 'is-held': held }" :style="held && { height: `${held.height}px`, marginBottom: `${-held.room}px` }">
      <div ref="heading" class="docs-heading-inner" :style="held && { top: `${held.top}px` }">
        <slot name="heading" />
        <TabsList class="docs-tabs">
          <TabsTrigger v-for="tab in tabs" :key="tab.id" :value="tab.id" class="docs-tabs-btn">
            {{ tab.label }}
          </TabsTrigger>
        </TabsList>
      </div>
    </div>
    <TabsContent v-for="tab in tabs" :key="tab.id" :value="tab.id" class="docs-tabs-panel">
      <slot :name="tab.id" />
    </TabsContent>
  </TabsRoot>
</template>

<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'

const props = defineProps<{
  tabs: Array<{ id: string, label: string }>
  /** Keeps the heading and the tabs in view, see useHeldHeading. */
  held?: { top: number, height: number, room: number }
}>()

const heading = useTemplateRef<HTMLElement>('heading')
defineExpose({ heading })

const active = defineModel<string>({ default: '' })
active.value ||= props.tabs[0]?.id ?? ''
</script>
