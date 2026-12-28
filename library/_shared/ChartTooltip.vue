<script setup lang="ts">
import { computed, inject } from 'vue'
import { MARKER } from './chart'
import type { ChartTip } from './chart'
import { useGlide } from './useGlide'

// The tooltip of ChartFrame. Its own component, so the marks of the chart
// aren't drawn again while it glides.
const props = defineProps<{ tip: ChartTip | null, width: number, height: number }>()

const onLeft = computed(() => props.tip !== null && props.tip.x > props.width / 2)
const marker = inject(MARKER, undefined)
// The last number is the side of the point: 0 is right, 100 is left. So it also glides across.
const glide = useGlide(() => props.tip && [marker?.value ?? props.tip.x, props.tip.y, onLeft.value ? 100 : 0], 0.5)
const tipStyle = computed(() => {
  if (!props.tip || !glide.value) return {}
  const [x, y, side] = glide.value as [number, number, number]
  return {
    maxWidth: `${Math.max(props.tip.x, props.width - props.tip.x) - 14}px`,
    // Moves up as it gets lower, so it never sticks out above or below the chart.
    transform: `translate(${x + 14 - side * 0.28}px, ${y}px) translate(${-side}%, ${-100 * Math.min(1, Math.max(0, y / props.height))}%)`,
  }
})
</script>

<template>
  <Transition name="tip">
    <div v-if="tip" class="tip" :style="tipStyle" aria-hidden="true">
      <p v-if="tip.title" class="title">{{ tip.title }}</p>
      <p v-for="(row, i) in tip.rows" :key="i" class="row">
        <span v-if="row.color" class="key" :style="{ background: row.color }" />
        <strong>{{ row.value }}</strong>
        <span v-if="row.label" class="name">{{ row.label }}</span>
      </p>
    </div>
  </Transition>
</template>

<style scoped>
.tip {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  box-sizing: border-box;
  width: max-content;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--remco-chart-tooltip-background, light-dark(#fff, #1f1f1f));
  color: var(--remco-chart-tooltip-color, light-dark(#161616, #f5f5f5));
  box-shadow: 0 0 0 1px light-dark(rgb(0 0 0 / 0.1), rgb(255 255 255 / 0.1)), 0 12px 32px rgb(0 0 0 / 0.28);
  font-size: 13px;
  line-height: 1.45;
  pointer-events: none;
  transition: opacity 0.14s ease-out;
  will-change: transform;
}

.tip p {
  margin: 0;
}

.title {
  margin-bottom: 4px;
  opacity: 0.7;
}

.row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.row strong {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.key {
  flex: none;
  width: 12px;
  height: 3px;
  border-radius: 2px;
}

.name {
  min-width: 0;
  overflow-wrap: anywhere;
  opacity: 0.7;
}

.tip-enter-from,
.tip-leave-to {
  opacity: 0;
}
</style>
