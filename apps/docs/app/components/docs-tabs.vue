<template>
  <!-- One slot per tab; Reka handles arrow keys, focus and aria. -->
  <TabsRoot v-model="active">
    <TabsList class="docs-tabs">
      <TabsTrigger v-for="tab in tabs" :key="tab.id" :value="tab.id" class="docs-tabs-btn">
        {{ tab.label }}
      </TabsTrigger>
    </TabsList>
    <TabsContent v-for="tab in tabs" :key="tab.id" :value="tab.id" class="docs-tabs-panel">
      <slot :name="tab.id" />
    </TabsContent>
  </TabsRoot>
</template>

<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'

const props = defineProps<{ tabs: Array<{ id: string, label: string }> }>()

const active = defineModel<string>({ default: '' })
active.value ||= props.tabs[0]?.id ?? ''
</script>
