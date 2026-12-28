<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { curveAt } from '../_shared/chart'
import type { ChartCurve, ChartPoint } from '../_shared/chart'
import { useGlide } from '../_shared/useGlide'

// What follows the pointer. Its own component, so a sparkline that nobody points
// at has none of this, and the drawing isn't made again while this glides.
const props = defineProps<{
  index: number
  points: ChartPoint[]
  curve: ChartCurve
  width: number
  height: number
  /** A line and a dot at the value. Bars light up instead. */
  marker: boolean
  radius: number
  color: string
  value: string
  name?: string
}>()

const root = useTemplateRef<HTMLElement>('root')
const glide = useGlide(() => [props.points[props.index]?.x ?? 0], 0.35)
const x = computed(() => glide.value?.[0] ?? 0)
const y = computed(() => curveAt(props.points, x.value, props.curve))

/** How far the tooltip may go to the left and right before it leaves the screen, and whether it fits above. */
const room = ref({ left: 0, right: 0, below: false })
function measure(): void {
  const box = root.value?.getBoundingClientRect()
  if (box) room.value = { left: 6 - box.left, right: document.documentElement.clientWidth - 6 - box.left, below: box.top < 34 }
}
onMounted(measure)
watch(() => props.index, measure)

// At the left edge it starts at the point, at the right edge it ends there: so it stays above the sparkline.
const tipStyle = computed(() => {
  const { left, right, below } = room.value
  const across = `clamp(${left}px, calc(${x.value}px - ${x.value / Math.max(1, props.width) * 100}%), calc(${right}px - 100%))`
  return { transform: `translate(${across}, ${below ? `${props.height + 6}px` : 'calc(-100% - 6px)'})` }
})
</script>

<template>
  <span ref="root" class="follow" aria-hidden="true">
    <template v-if="marker">
      <span class="guide" :style="{ transform: `translateX(${x}px)` }" />
      <span
        v-if="Number.isFinite(y)" class="at"
        :style="{ width: `${radius * 2}px`, height: `${radius * 2}px`, margin: `${-radius}px`, background: color, transform: `translate(${x}px, ${y}px)` }"
      />
    </template>
    <span class="tip" :style="tipStyle"><strong>{{ value }}</strong>{{ ' ' }}<span v-if="name" class="name">{{ name }}</span></span>
  </span>
</template>

<style scoped>
.follow {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

.guide,
.at,
.tip {
  position: absolute;
  top: 0;
  left: 0;
}

.guide {
  width: 1px;
  height: 100%;
  margin-left: -0.5px;
  background: var(--remco-chart-axis, color-mix(in srgb, currentcolor 32%, transparent));
}

.at {
  border-radius: 50%;
  box-shadow: 0 0 0 1.5px var(--remco-chart-surface, Canvas);
}

.tip {
  box-sizing: border-box;
  width: max-content;
  max-width: calc(100vw - 12px);
  padding: 3px 8px;
  overflow: hidden;
  border-radius: 7px;
  background: var(--remco-chart-tooltip-background, light-dark(#fff, #1f1f1f));
  color: var(--remco-chart-tooltip-color, light-dark(#161616, #f5f5f5));
  box-shadow: 0 0 0 1px light-dark(rgb(0 0 0 / 0.1), rgb(255 255 255 / 0.1)), 0 6px 18px rgb(0 0 0 / 0.24);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  letter-spacing: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tip strong {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.name {
  opacity: 0.7;
}
</style>
