<script setup lang="ts" generic="Item extends GooeyListItem">
import { computed, nextTick, useId, useTemplateRef, watch } from 'vue'
import GooLayer from '../_shared/GooLayer.vue'

export interface GooeyListItem {
  label: string
  /** Smaller text at the end of the row. */
  note?: string
  /** Makes it a link. */
  href?: string
}

const props = withDefaults(defineProps<{
  items: Item[]
  title: string
  note?: string
  gap?: number
  rowHeight?: number
  radius?: number
  softness?: number
  stretch?: number
  bounce?: number
  duration?: number
  stagger?: number
}>(), {
  note: '',
  gap: 14,
  rowHeight: 56,
  radius: 28,
  softness: 5,
  stretch: 0.2,
  bounce: 0.35,
  duration: 0.6,
  stagger: 0.05,
})
const emit = defineEmits<{ select: [item: Item, index: number] }>()
const isOpen = defineModel<boolean>('open', { default: false })

const id = useId()
const root = useTemplateRef<HTMLDivElement>('root')
const goo = useTemplateRef<InstanceType<typeof GooLayer>>('goo')
const ready = computed(() => goo.value?.ready ?? false)
const targets = () => [...root.value?.querySelectorAll('[data-drop]') ?? []]

const style = computed(() => ({
  '--gap': `${props.gap}px`,
  '--row': `${props.rowHeight}px`,
  '--radius': `${props.radius}px`,
  '--duration': `${props.duration}s`,
  '--ease': `cubic-bezier(0.34, ${1 + props.bounce * 1.2}, 0.64, 1)`,
}))
const delay = (index: number) => ({ '--delay': `${(isOpen.value ? index : props.items.length - 1 - index) * props.stagger}s` })

watch([isOpen, () => ({ ...props })], () => nextTick(() => goo.value?.wake()))
</script>

<template>
  <div ref="root" class="remco-gooey-list" :class="{ 'is-open': isOpen, 'is-liquid': ready }" :style="style">
    <GooLayer ref="goo" :targets="targets" :softness="softness" :stretch="stretch" />
    <button type="button" class="remco-gooey-list__head" data-drop :aria-expanded="isOpen" :aria-controls="id" @click="isOpen = !isOpen">
      <span class="remco-gooey-list__icon" aria-hidden="true">
        <slot name="icon" :open="isOpen">
          <svg viewBox="0 0 24 24"><path d="M3 6h6l2 2h10v11H3z" /></svg>
        </slot>
      </span>
      <span class="remco-gooey-list__label">{{ title }}</span>
      <small v-if="note">{{ note }}</small>
      <svg class="remco-gooey-list__arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
    </button>
    <ul :id="id">
      <li v-for="(item, index) in items" :key="index" class="remco-gooey-list__row" data-drop :style="delay(index)">
        <component :is="item.href ? 'a' : 'button'" :href="item.href" :type="item.href ? undefined : 'button'" class="remco-gooey-list__action" @click="emit('select', item, index)">
          <slot name="item" :item="item" :index="index">
            <span class="remco-gooey-list__label">{{ item.label }}</span>
            <small v-if="item.note">{{ item.note }}</small>
          </slot>
        </component>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.remco-gooey-list {
  position: relative;
  isolation: isolate;
  width: 100%;
  color: var(--remco-gooey-color, light-dark(#0e0e0e, #f1f2ee));
}

.remco-gooey-list__head,
.remco-gooey-list__action {
  box-sizing: border-box;
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  height: var(--row);
  margin: 0;
  padding: 0 20px;
  border: 0;
  border-radius: var(--radius);
  background: none;
  color: inherit;
  font: inherit;
  line-height: 1.2;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.remco-gooey-list__head {
  position: relative;
  z-index: 1;
}

.remco-gooey-list:not(.is-liquid) [data-drop] {
  background: var(--remco-gooey-fill, light-dark(#fff, #262624));
}

:is(.remco-gooey-list__head, .remco-gooey-list__action):focus-visible {
  outline: 2px solid var(--remco-gooey-focus, currentcolor);
  outline-offset: -4px;
}

.remco-gooey-list__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

small {
  flex: none;
  font-size: 0.85em;
  opacity: 0.6;
}

.remco-gooey-list__action small,
.remco-gooey-list__arrow {
  margin-left: auto;
}

svg:not(.remco-goo-layer) {
  display: block;
  flex: none;
  width: 20px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.is-open .remco-gooey-list__arrow {
  transform: rotate(180deg);
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Closed, every row lies behind the one above it. */
.remco-gooey-list__row {
  height: var(--row);
  margin: calc(var(--row) * -1) 0 0;
  border-radius: var(--radius);
  transform: scale(0.94);
  visibility: hidden;
}

.remco-gooey-list__action {
  opacity: 0;
}

.is-open .remco-gooey-list__row {
  margin-top: var(--gap);
  transform: none;
  visibility: visible;
}

.is-open .remco-gooey-list__action {
  opacity: 0.8;
}

.is-open .remco-gooey-list__action:hover {
  opacity: 1;
}

@media (prefers-reduced-motion: no-preference) {
  .remco-gooey-list__arrow {
    transition: transform var(--duration) var(--ease);
  }

  .remco-gooey-list__row {
    transition: margin var(--duration) var(--ease) var(--delay), transform var(--duration) var(--ease) var(--delay), visibility 0s calc(var(--duration) + var(--delay));
  }

  .is-open .remco-gooey-list__row {
    transition: margin var(--duration) var(--ease) var(--delay), transform var(--duration) var(--ease) var(--delay), visibility 0s;
  }

  .remco-gooey-list__action {
    transition: opacity 0.15s;
  }

  .is-open .remco-gooey-list__action {
    transition: opacity 0.3s calc(var(--delay) + var(--duration) * 0.3);
  }

  .is-open .remco-gooey-list__action:hover {
    transition: opacity 0.15s;
  }
}

/* Without JavaScript nothing can open it, so everything is there. */
@media (scripting: none) {
  .remco-gooey-list__row {
    margin-top: var(--gap);
    transform: none;
    visibility: visible;
  }

  .remco-gooey-list__action {
    opacity: 1;
  }
}
</style>
