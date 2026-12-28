<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import GooLayer from '../_shared/GooLayer.vue'

const props = withDefaults(defineProps<{
  label?: string
  min?: number
  max?: number
  step?: number
  unit?: string
  bubble?: boolean
  dots?: number
  size?: number
  thickness?: number
  softness?: number
  stretch?: number
  smoothing?: number
}>(), {
  label: 'Value',
  min: 0,
  max: 100,
  step: 1,
  unit: '',
  bubble: false,
  dots: 0,
  size: 32,
  thickness: 10,
  softness: 4,
  stretch: 0.8,
  smoothing: 0.2,
})
const value = defineModel<number>({ default: 40 })

const root = useTemplateRef<HTMLDivElement>('root')
const goo = useTemplateRef<InstanceType<typeof GooLayer>>('goo')
const ready = computed(() => goo.value?.ready ?? false)
const held = ref(false)
const targets = () => [...root.value?.querySelectorAll('[data-drop]') ?? []]

const share = computed(() => Math.min(1, Math.max(0, (value.value - props.min) / (props.max - props.min || 1))))
const style = computed(() => ({
  '--share': share.value,
  '--size': `${props.size}px`,
  '--thickness': `${props.thickness}px`,
  '--smoothing': `${props.smoothing}s`,
}))

watch([value, held, () => ({ ...props })], () => nextTick(() => goo.value?.wake()))
</script>

<template>
  <div ref="root" class="remco-gooey-slider" :class="{ 'is-held': held, 'is-liquid': ready, 'has-bubble': bubble }" :style="style">
    <GooLayer ref="goo" :targets="targets" :softness="softness" :stretch="stretch" />
    <span class="remco-gooey-slider__track" data-drop aria-hidden="true" />
    <span v-for="dot in dots" :key="dot" class="remco-gooey-slider__dot" data-drop aria-hidden="true" :style="{ '--at': dots > 1 ? (dot - 1) / (dots - 1) : 0.5 }" />
    <span v-if="bubble" class="remco-gooey-slider__bubble" data-drop aria-hidden="true"><span>{{ value }}{{ unit }}</span></span>
    <span class="remco-gooey-slider__thumb" data-drop aria-hidden="true" />
    <input
      type="range"
      :aria-label="label"
      :aria-valuetext="`${value}${unit}`"
      :min="min"
      :max="max"
      :step="step"
      :value="value"
      @input="value = Number(($event.target as HTMLInputElement).value)"
      @pointerdown="held = true"
      @pointerup="held = false"
      @pointercancel="held = false"
      @focus="held ||= ($event.target as HTMLElement).matches(':focus-visible')"
      @keydown="held = true"
      @blur="held = false"
    >
  </div>
</template>

<style scoped>
.remco-gooey-slider {
  position: relative;
  isolation: isolate;
  width: 100%;
  height: calc(var(--size) * 1.4);
  color: var(--remco-gooey-color, light-dark(#0e0e0e, #f1f2ee));
}

.remco-gooey-slider.has-bubble {
  padding-top: calc(var(--size) * 1.4 + 10px);
}

.remco-gooey-slider > span {
  position: absolute;
  bottom: calc(var(--size) * 0.7);
  border-radius: 99px;
  pointer-events: none;
}

.remco-gooey-slider:not(.is-liquid) > span {
  background: var(--remco-gooey-fill, light-dark(#fff, #262624));
}

.remco-gooey-slider > .remco-gooey-slider__track {
  right: 0;
  left: 0;
  height: var(--thickness);
  margin-bottom: calc(var(--thickness) / -2);
}

/* The middle of the native thumb runs from half a thumb to half a thumb before the end. */
.remco-gooey-slider > .remco-gooey-slider__thumb,
.remco-gooey-slider > .remco-gooey-slider__bubble {
  left: calc((100% - var(--size)) * var(--share));
  width: var(--size);
  height: var(--size);
  margin-bottom: calc(var(--size) / -2);
}

.remco-gooey-slider > .remco-gooey-slider__dot {
  left: calc(var(--size) / 2 + (100% - var(--size)) * var(--at));
  width: calc(var(--thickness) + 8px);
  height: calc(var(--thickness) + 8px);
  margin: 0 0 calc(var(--thickness) / -2 - 4px) calc(var(--thickness) / -2 - 4px);
}

.remco-gooey-slider > .remco-gooey-slider__bubble {
  display: grid;
  place-items: center;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.remco-gooey-slider__bubble > span {
  opacity: 0;
}

.is-held .remco-gooey-slider__bubble {
  transform: translateY(calc(var(--size) * -1.5 - 4px)) scale(1.5);
}

/* The number itself stays the size it is. */
.is-held .remco-gooey-slider__bubble > span {
  opacity: 1;
  transform: scale(0.667);
}

.is-held .remco-gooey-slider__thumb {
  transform: scale(1.12);
}

input {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  height: calc(var(--size) * 1.4);
  margin: 0;
  background: none;
  cursor: grab;
  appearance: none;
  touch-action: pan-y;
}

input:active {
  cursor: grabbing;
}

input:focus-visible {
  outline: 2px solid var(--remco-gooey-focus, currentcolor);
  outline-offset: 4px;
  border-radius: 99px;
}

input::-webkit-slider-thumb {
  width: var(--size);
  height: calc(var(--size) * 1.4);
  appearance: none;
  opacity: 0;
}

input::-moz-range-thumb {
  width: var(--size);
  height: calc(var(--size) * 1.4);
  border: 0;
  opacity: 0;
}

@media (prefers-reduced-motion: no-preference) {
  .remco-gooey-slider__thumb,
  .remco-gooey-slider__bubble {
    transition: left var(--smoothing) cubic-bezier(0.2, 0.8, 0.2, 1), transform 0.45s cubic-bezier(0.34, 1.5, 0.64, 1);
  }

  .remco-gooey-slider__bubble > span {
    transition: opacity 0.2s;
  }
}
</style>
