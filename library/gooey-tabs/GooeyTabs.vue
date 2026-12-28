<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import GooLayer from '../_shared/GooLayer.vue'

export interface GooeyTab {
  label: string
  /** Makes it a link. */
  href?: string
}

const props = withDefaults(defineProps<{
  items: GooeyTab[]
  label?: string
  look?: 'pill' | 'line' | 'dots'
  trail?: number
  duration?: number
  bounce?: number
  softness?: number
  stretch?: number
}>(), {
  label: 'Sections',
  look: 'pill',
  trail: 0.6,
  duration: 0.45,
  bounce: 0.2,
  softness: 8,
  stretch: 0.3,
})
const active = defineModel<number>({ default: 0 })

const root = useTemplateRef<HTMLElement>('root')
const goo = useTemplateRef<InstanceType<typeof GooLayer>>('goo')
const ready = computed(() => goo.value?.ready ?? false)
/** Where the drops go: the chosen tab. */
const place = ref({ x: 0, y: 0, width: 0, height: 0 })
/** The first placing is not a movement. */
const placed = ref(false)
const targets = () => [...root.value?.querySelectorAll(props.look === 'dots' ? '.remco-gooey-tabs__drop, .remco-gooey-tabs__dot' : '.remco-gooey-tabs__drop') ?? []]

// The first drop goes ahead, the second follows and pulls a thread between them.
const drops = computed(() => [1, 1 + props.trail].map(slower => ({
  width: `${place.value.width}px`,
  height: `${place.value.height}px`,
  transform: `translate(${place.value.x}px, ${place.value.y}px)`,
  transitionDuration: placed.value ? `${props.duration * slower}s` : '0s',
  transitionTimingFunction: `cubic-bezier(0.34, ${1 + props.bounce * 1.2}, 0.64, 1)`,
})))

function measure(): void {
  const tab = root.value?.querySelectorAll<HTMLElement>('.remco-gooey-tabs__tab')[active.value]
  if (!tab) return
  const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = tab
  if (props.look === 'line') place.value = { x: left + 12, y: top + height - 5, width: Math.max(8, width - 24), height: 5 }
  else if (props.look === 'dots') place.value = { x: left + width / 2 - 11, y: top + height / 2 - 11, width: 22, height: 22 }
  else place.value = { x: left, y: top, width, height }
}

let sizes: ResizeObserver | undefined
onMounted(async () => {
  measure()
  await nextTick()
  goo.value?.wake()
  sizes = new ResizeObserver(measure)
  if (root.value) sizes.observe(root.value)
  for (const tab of root.value?.querySelectorAll('.remco-gooey-tabs__tab') ?? []) sizes.observe(tab)
  requestAnimationFrame(() => { placed.value = true })
})
onBeforeUnmount(() => sizes?.disconnect())
watch([active, () => props.look, () => props.items], async () => {
  await nextTick()
  measure()
  await nextTick()
  goo.value?.wake()
})
</script>

<template>
  <nav ref="root" class="remco-gooey-tabs" :class="[`is-${look}`, { 'is-liquid': ready }]" :aria-label="label">
    <GooLayer ref="goo" :targets="targets" :softness="look === 'pill' ? softness * 0.8 : softness * 0.4" :stretch="stretch" />
    <span v-for="(style, index) in drops" :key="index" class="remco-gooey-tabs__drop" :style="style" aria-hidden="true" />
    <component
      :is="item.href ? 'a' : 'button'"
      v-for="(item, index) in items"
      :key="index"
      :href="item.href"
      :type="item.href ? undefined : 'button'"
      class="remco-gooey-tabs__tab"
      :class="{ 'is-active': index === active }"
      :aria-current="index === active ? 'true' : undefined"
      @click="active = index"
    >
      <span v-if="look === 'dots'" class="remco-gooey-tabs__dot" />
      <span class="remco-gooey-tabs__label">{{ item.label }}</span>
    </component>
  </nav>
</template>

<style scoped>
.remco-gooey-tabs {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  max-width: 100%;
  color: var(--remco-gooey-color, light-dark(#0e0e0e, #f1f2ee));
}

.remco-gooey-tabs__tab {
  box-sizing: border-box;
  position: relative;
  margin: 0;
  padding: 0.65em 1.2em;
  border: 0;
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  line-height: 1.2;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
}

.remco-gooey-tabs__tab:focus-visible {
  outline: 2px solid var(--remco-gooey-focus, currentcolor);
  outline-offset: 2px;
}

.remco-gooey-tabs__label {
  opacity: 0.6;
}

.remco-gooey-tabs__tab:hover .remco-gooey-tabs__label,
.is-active .remco-gooey-tabs__label {
  opacity: 1;
}

.remco-gooey-tabs__drop {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 99px;
  pointer-events: none;
  transition-property: none;
}

/* Until the liquid is there, the chosen tab has its own background. */
.remco-gooey-tabs:not(.is-liquid) :is(.is-active, .remco-gooey-tabs__dot) {
  background: var(--remco-gooey-fill, light-dark(#fff, #262624));
}

.is-dots .remco-gooey-tabs__tab {
  display: grid;
  place-items: center;
  width: 32px;
  height: 40px;
  padding: 0;
}

.remco-gooey-tabs__dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
}

.is-dots .remco-gooey-tabs__label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

@media (prefers-reduced-motion: no-preference) {
  .remco-gooey-tabs__drop {
    transition-property: transform, width;
  }

  .remco-gooey-tabs__label {
    transition: opacity 0.25s;
  }
}
</style>
