<template>
  <div class="docs-playground">
    <!-- Ends above the code, so the sticky preview stops there. -->
    <div class="docs-playground-main">
      <div ref="preview" class="docs-demo docs-playground-preview" :class="{ 'is-sticky': sticky }" :style="{ '--preview-height': `${height}px` }">
        <component :is="item.demo" :settings="values" />
      </div>

      <form class="docs-playground-controls" @submit.prevent>
        <div v-for="setting in controls" :key="setting.name" class="docs-playground-field">
          <div class="docs-playground-label">
            <label :id="`${id}-${setting.name}`" :for="inputId(setting)">{{ setting.name }}</label>
            <output v-if="setting.type === 'number'">{{ values[setting.name] }}</output>
          </div>

          <SliderRoot
            v-if="setting.type === 'number'"
            class="docs-slider"
            :model-value="[numberValue(setting)]"
            :min="setting.min"
            :max="setting.max"
            :step="setting.step ?? 1"
            @update:model-value="values[setting.name] = $event?.[0]"
          >
            <SliderTrack class="docs-slider-track"><SliderRange class="docs-slider-range" /></SliderTrack>
            <SliderThumb class="docs-slider-thumb" :aria-labelledby="`${id}-${setting.name}`" />
          </SliderRoot>

          <SwitchRoot
            v-else-if="setting.type === 'boolean'"
            :id="inputId(setting)"
            class="docs-switch"
            :model-value="Boolean(values[setting.name])"
            @update:model-value="values[setting.name] = $event"
          >
            <SwitchThumb class="docs-switch-thumb" />
          </SwitchRoot>

          <SelectRoot
            v-else-if="setting.type === 'choice'"
            :model-value="String(values[setting.name] ?? '')"
            @update:model-value="values[setting.name] = $event"
          >
            <SelectTrigger :id="inputId(setting)" class="docs-input docs-select" :aria-labelledby="`${id}-${setting.name}`">
              <SelectValue /><Icon name="mdi:chevron-down" />
            </SelectTrigger>
            <SelectPortal to=".docs-shell">
              <SelectContent class="docs-select-menu" position="popper" :side-offset="4" data-lenis-prevent>
                <SelectViewport>
                  <SelectItem v-for="option in setting.options" :key="option" :value="option" class="docs-select-option">
                    <SelectItemText>{{ option }}</SelectItemText>
                  </SelectItem>
                </SelectViewport>
              </SelectContent>
            </SelectPortal>
          </SelectRoot>

          <div v-else-if="setting.type === 'color'" class="docs-playground-color">
            <input
              :id="inputId(setting)"
              type="color"
              :value="values[setting.name] || '#f1f2ee'"
              @input="values[setting.name] = ($event.target as HTMLInputElement).value"
            >
            <button type="button" class="docs-button" @click="values[setting.name] = setting.default">Default</button>
          </div>

          <input
            v-else
            :id="inputId(setting)"
            class="docs-input"
            type="text"
            :value="values[setting.name]"
            @input="values[setting.name] = ($event.target as HTMLInputElement).value || undefined"
          >
        </div>

        <p v-if="controls.length === 0">This component has no settings.</p>
        <button v-else type="button" class="docs-button" @click="reset">Reset all</button>
      </form>
    </div>

    <NuxtDocsCodeBlock :code="usageSnippet(item.name, item.meta, values)" label="app.vue" />
  </div>
</template>

<script setup lang="ts">
import {
  SelectContent, SelectItem, SelectItemText, SelectPortal, SelectRoot, SelectTrigger, SelectValue, SelectViewport,
  SliderRange, SliderRoot, SliderThumb, SliderTrack, SwitchRoot, SwitchThumb,
} from 'reka-ui'
import type { LibrarySetting, LibraryValues } from '~/types/library'
import type { LibraryItem } from '~/utils/library'

const props = defineProps<{
  item: LibraryItem
  /** Values to begin with, instead of the defaults. */
  start?: LibraryValues
}>()

const id = useId()
const controls = props.item.meta.settings.filter(setting => setting.type !== 'advanced')
const defaults = (): LibraryValues => Object.fromEntries(controls.map(setting => [setting.name, setting.default ?? undefined]))
const values = ref<LibraryValues>({ ...defaults(), ...props.start })

// The slider and its thumb have no single form element a <label> can point to.
const inputId = (setting: LibrarySetting) => setting.type === 'number' ? undefined : `${id}-${setting.name}-input`
const numberValue = (setting: LibrarySetting) => Number(values.value[setting.name] ?? setting.min ?? 0)

// The preview stays in view while you change the settings. Not when it is taller than the screen, or when the
// component plays with the scroll of the page: those have to move along. On a phone the settings are below
// it and need room too.
const preview = useTemplateRef<HTMLElement>('preview')
const { height } = useElementSize(preview)
const screen = useWindowSize()
const sticky = computed(() => props.item.meta.category !== 'Scroll'
  && height.value <= screen.height.value * (screen.width.value > 768 ? 1 : 0.6))

function reset() {
  values.value = defaults()
}
</script>
