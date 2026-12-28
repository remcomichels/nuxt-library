<script setup lang="ts">
import type { LibraryValues } from '~/types/library'

definePageMeta({ layout: 'docs' })

const route = useRoute()
const item = LIBRARY.find(({ name }) => name === route.params.name)
if (!item) throw createError({ status: 404, statusText: 'This component does not exist', fatal: true })

const { name, meta } = item
// Their variants get the full width with the code below, the others are cards.
const wideVariants = ['Charts', 'Backgrounds', 'Image', 'Text', 'Pointer', 'Page', 'Gallery', 'Scroll', 'Loaders', 'Gooey', 'Metal', 'Motion'].includes(meta.category)
const variantGroups = [...new Set(meta.variants?.map(({ group }) => group))]
  .map(title => ({ title, variants: meta.variants!.filter(({ group }) => group === title) }))
const dependencies = Object.keys(meta.dependencies)

useSeoMeta({ title: `${meta.title} | remco/ui`, description: meta.description })

const tabs = [
  { id: 'preview', label: 'Preview' },
  { id: 'usage', label: 'Install & Usage' },
  { id: 'settings', label: 'Settings' },
  { id: 'playground', label: 'Playground' },
]

// Opens a variant in the playground. Choosing the tab yourself starts from the defaults.
const tab = ref('preview')
const start = ref<LibraryValues>()
const tabsTop = useTemplateRef<HTMLElement>('tabsTop')
async function adjust(settings: LibraryValues) {
  start.value = settings
  tab.value = 'playground'
  await nextTick()
  tabsTop.value?.scrollIntoView({ block: 'start' })
}
watch(tab, (now) => { if (now !== 'playground') start.value = undefined })

// The search leads to one variant or setting: open its tab, scroll there and light it up for a moment.
const jump = useState('docsJump', () => 0)
let jumpTimer: ReturnType<typeof setTimeout> | undefined
function showAnchor() {
  const id = route.hash.slice(1)
  if (!/^(variant|setting)-/.test(id)) return
  tab.value = id.startsWith('setting') ? 'settings' : 'preview'
  clearTimeout(jumpTimer)
  // After Lenis, which puts every new page at its top.
  jumpTimer = setTimeout(() => {
    const element = document.getElementById(id)
    element?.scrollIntoView({ block: 'center' })
    element?.animate([{ backgroundColor: 'light-dark(rgb(14 14 14 / 0.12), rgb(241 242 238 / 0.2))' }, {}], { duration: 1800, easing: 'ease-in' })
  }, 100)
}
onMounted(showAnchor)
watch(jump, showAnchor)
onBeforeUnmount(() => clearTimeout(jumpTimer))

// Only for an item with `holdHeading`: the cards pile up right below the title and the tabs.
const tabsBlock = useTemplateRef<{ heading: HTMLElement | null }>('tabsBlock')
const example = useTemplateRef<HTMLElement>('example')
const held = useHeldHeading(meta.holdHeading === true, computed(() => tabsBlock.value?.heading ?? null), example)
// The title and tabs look the same at the top of the page, so another tab can start there without a jump.
watch(tab, async () => {
  if (!held.value) return
  await nextTick()
  window.scrollTo({ top: 0, behavior: 'instant' })
})

const settingRows = meta.settings.map(setting => ({
  id: anchor('setting', setting.name),
  name: setting.name,
  type: setting.type === 'choice' ? setting.options!.join(' | ') : setting.type,
  // With an example there is no real default: you have to fill it in yourself.
  default: setting.example !== undefined || setting.default === undefined || setting.default === null ? undefined : String(setting.default),
  description: setting.description,
}))
const variableRows = meta.cssVariables.map(variable => ({ ...variable, type: 'CSS value' }))
const variableCode = `:root {\n${meta.cssVariables.map(variable => `  ${variable.name}: ${variable.default};`).join('\n')}\n}`
</script>

<template>
  <div>
    <NuxtDocsTabs ref="tabsBlock" v-model="tab" :tabs="tabs" :held="held" :class="{ 'docs-holds-heading': meta.holdHeading }">
      <template #heading>
        <div class="docs-content">
          <p class="docs-eyebrow">{{ meta.category }}</p>
          <h1>{{ meta.title }}</h1>
          <p class="docs-lead">{{ meta.description }}</p>
        </div>
        <div ref="tabsTop" class="docs-tabs-top" />
      </template>

      <template #preview>
        <!-- Outside .docs-content, so the docs' text styles don't reach the demo. -->
        <div ref="example" class="docs-demo"><component :is="item.demo" :settings="held && { top: held.pile }" /></div>
        <template v-if="meta.variants?.length">
          <div class="docs-content">
            <h2 v-if="!variantGroups[0]?.title">Variants</h2>
            <p v-if="wideVariants && meta.usage">The code shows only the tag. The data that goes with it is under Install &amp; Usage.</p>
          </div>
          <section v-for="group in variantGroups" :key="group.title">
            <h2 v-if="group.title" class="docs-variants-heading">{{ group.title }}</h2>
            <ul class="docs-variants" :class="{ 'is-wide': wideVariants, 'is-grouped': group.title }">
              <NuxtDocsVariant v-for="(variant, index) in group.variants" :key="variant.name" :half="Boolean(group.title) && (index > 0 || group.variants.length % 2 === 0)" :item="item" :variant="variant" :wide="wideVariants" @adjust="adjust(variant.settings)" />
            </ul>
          </section>
        </template>
        <div class="docs-content">
          <h2>How it works</h2>
          <p>{{ meta.howItWorks }}</p>
          <h2>When to use it</h2>
          <p>{{ meta.useWhen }}</p>
        </div>
      </template>

      <template #usage>
        <div class="docs-content">
          <h2>Add it to a website</h2>
          <p>Run this in the root of the website:</p>
          <NuxtDocsCodeBlock :code="`remco add ${name}`" label="Terminal" />
          <p>
            The files appear in <code>app/components/remco/{{ name }}</code> and are yours to edit.
            <template v-if="dependencies.length > 0">
              It also installs <code>{{ dependencies.join(', ') }}</code> if the website doesn't have it yet.
            </template>
          </p>
          <h2>Use it</h2>
          <p>No import needed in Nuxt:</p>
          <NuxtDocsCodeBlock :code="usageSnippet(name, meta, {})" label="app.vue" />
        </div>
      </template>

      <template #settings>
        <div class="docs-content">
          <NuxtDocsPropsTable v-if="settingRows.length > 0" :rows="settingRows" />
          <p v-else>This component has no settings.</p>
          <template v-if="variableRows.length > 0">
            <h2>CSS variables</h2>
            <p>Set these in your own CSS, for the whole site or for one element:</p>
            <NuxtDocsPropsTable :rows="variableRows" />
            <NuxtDocsCodeBlock :code="variableCode" label="CSS" />
          </template>
        </div>
      </template>

      <template #playground>
        <NuxtDocsPlayground :item="item" :start="start" />
      </template>
    </NuxtDocsTabs>
  </div>
</template>
