<script setup lang="ts" generic="Item extends GooeyMenuItem">
import { computed, nextTick, onBeforeUnmount, onMounted, useId, useTemplateRef, watch } from 'vue'
import GooLayer from '../_shared/GooLayer.vue'

export interface GooeyMenuItem {
  /** Read by screen readers, and shown when you point at the button. */
  label: string
  /** The `d` of an SVG path of 24 by 24, drawn as a line. */
  icon?: string
  /** Makes it a link. */
  href?: string
}

const props = withDefaults(defineProps<{
  items: Item[]
  label?: string
  layout?: 'arc' | 'line'
  direction?: 'up' | 'right' | 'down' | 'left'
  distance?: number
  spread?: number
  size?: number
  softness?: number
  stretch?: number
  bounce?: number
  duration?: number
  stagger?: number
}>(), {
  label: 'Menu',
  layout: 'arc',
  direction: 'up',
  distance: 84,
  spread: 160,
  size: 56,
  softness: 9,
  stretch: 0.5,
  bounce: 0.5,
  duration: 0.6,
  stagger: 0.04,
})
const emit = defineEmits<{ select: [item: Item, index: number] }>()
const isOpen = defineModel<boolean>('open', { default: false })

/** Degrees, clockwise from the right. */
const DIRECTIONS = { right: 0, down: 90, left: 180, up: 270 }

const id = useId()
const root = useTemplateRef<HTMLDivElement>('root')
const button = useTemplateRef<HTMLButtonElement>('button')
const goo = useTemplateRef<InstanceType<typeof GooLayer>>('goo')
const ready = computed(() => goo.value?.ready ?? false)
const targets = () => [button.value, ...root.value?.querySelectorAll('.remco-gooey-menu__item') ?? []]

/** Where button number `index` goes, in px from the middle. */
function place(index: number): { x: number, y: number } {
  const count = props.items.length
  const middle = DIRECTIONS[props.direction] ?? 270
  if (props.layout === 'line') {
    const angle = middle * Math.PI / 180
    return { x: Math.cos(angle) * props.distance * (index + 1), y: Math.sin(angle) * props.distance * (index + 1) }
  }
  // All the way round, the first and the last would end up in the same place.
  const step = count < 2 ? 0 : props.spread / (props.spread >= 360 ? count : count - 1)
  const angle = (middle + (index - (count - 1) / 2) * step) * Math.PI / 180
  return { x: Math.cos(angle) * props.distance, y: Math.sin(angle) * props.distance }
}

const style = computed(() => ({
  '--size': `${props.size}px`,
  '--duration': `${props.duration}s`,
  '--ease': `cubic-bezier(0.34, ${1 + props.bounce * 1.2}, 0.64, 1)`,
}))
const itemStyle = (index: number) => {
  const { x, y } = place(index)
  const turn = isOpen.value ? index : props.items.length - 1 - index
  return { '--x': `${x.toFixed(1)}px`, '--y': `${y.toFixed(1)}px`, '--delay': `${turn * props.stagger}s` }
}

function close(): void {
  // Only when the focus is about to disappear with the buttons.
  if (root.value?.querySelector('ul')?.contains(document.activeElement)) button.value?.focus()
  isOpen.value = false
}

function choose(item: Item, index: number): void {
  emit('select', item, index)
  close()
}

function onOutside(event: PointerEvent): void {
  if (isOpen.value && !root.value?.contains(event.target as Node)) close()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !isOpen.value) return
  event.stopPropagation()
  close()
}

watch([isOpen, () => ({ ...props })], () => nextTick(() => goo.value?.wake()))
onMounted(() => document.addEventListener('pointerdown', onOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>

<template>
  <div ref="root" class="remco-gooey-menu" :class="{ 'is-open': isOpen, 'is-liquid': ready }" :style="style" @keydown="onKeydown">
    <GooLayer ref="goo" :targets="targets" :softness="softness" :stretch="stretch" />
    <button ref="button" type="button" class="remco-gooey-menu__button" :aria-expanded="isOpen" :aria-controls="id" :aria-label="label" @click="isOpen = !isOpen">
      <span class="remco-gooey-menu__sign">
        <slot name="button" :open="isOpen">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </slot>
      </span>
    </button>
    <ul :id="id">
      <li v-for="(item, index) in items" :key="index" class="remco-gooey-menu__item" :style="itemStyle(index)">
        <component :is="item.href ? 'a' : 'button'" :href="item.href" :type="item.href ? undefined : 'button'" :aria-label="item.label" :title="item.label" @click="choose(item, index)">
          <slot name="item" :item="item" :index="index">
            <svg v-if="item.icon" viewBox="0 0 24 24" aria-hidden="true"><path :d="item.icon" /></svg>
            <template v-else>{{ item.label.slice(0, 1) }}</template>
          </slot>
        </component>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.remco-gooey-menu {
  position: relative;
  isolation: isolate;
  width: var(--size);
  height: var(--size);
  color: var(--remco-gooey-color, light-dark(#0e0e0e, #f1f2ee));
}

.remco-gooey-menu__button,
.remco-gooey-menu__item,
.remco-gooey-menu__item > * {
  box-sizing: border-box;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: inherit;
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}

.remco-gooey-menu__button {
  position: relative;
  z-index: 1;
}

/* Until the liquid is there, they are ordinary round buttons. */
.remco-gooey-menu:not(.is-liquid) :is(.remco-gooey-menu__button, .remco-gooey-menu__item) {
  background: var(--remco-gooey-fill, light-dark(#fff, #262624));
}

:is(.remco-gooey-menu__button, .remco-gooey-menu__item > *):focus-visible {
  outline: 2px solid var(--remco-gooey-focus, currentcolor);
  outline-offset: 3px;
}

.remco-gooey-menu svg:not(.remco-goo-layer) {
  width: 42%;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.remco-gooey-menu__sign {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
}

.is-open .remco-gooey-menu__sign {
  transform: rotate(135deg);
}

ul {
  position: absolute;
  inset: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.remco-gooey-menu__item {
  position: absolute;
  inset: 0;
  transform: scale(0.7);
  visibility: hidden;
}

.remco-gooey-menu__item > * {
  opacity: 0;
}

.is-open .remco-gooey-menu__item {
  transform: translate(var(--x), var(--y));
  visibility: visible;
}

.is-open .remco-gooey-menu__item > * {
  opacity: 1;
}

@media (hover: hover) {
  .is-open .remco-gooey-menu__item:hover {
    transform: translate(var(--x), var(--y)) scale(1.14);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .remco-gooey-menu__sign {
    transition: transform var(--duration) var(--ease);
  }

  .remco-gooey-menu__item {
    transition: transform var(--duration) var(--ease) var(--delay), visibility 0s calc(var(--duration) + var(--delay));
  }

  .is-open .remco-gooey-menu__item {
    transition: transform var(--duration) var(--ease) var(--delay), visibility 0s;
  }

  .remco-gooey-menu__item > * {
    transition: opacity 0.15s;
  }

  .is-open .remco-gooey-menu__item > * {
    transition: opacity 0.25s calc(var(--delay) + var(--duration) * 0.25);
  }
}

/* Without JavaScript nothing can open it, so everything is there. */
@media (scripting: none) {
  .remco-gooey-menu__item {
    transform: translate(var(--x), var(--y));
    visibility: visible;
  }

  .remco-gooey-menu__item > * {
    opacity: 1;
  }
}
</style>
